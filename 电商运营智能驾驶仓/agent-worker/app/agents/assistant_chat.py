"""助手会话：按场景拉数 → LLM/规则生成结构化结论。"""

from __future__ import annotations

import json
import re
from typing import Any

from app.config import Settings
from app.llm.client import LlmClient
from app.orchestrator import Orchestrator
from app.tools import nest_client

ASSISTANT_SYSTEM = (
    "你是电商运营助手。只输出一个 JSON 对象，不要 Markdown。"
    "字段：content(string 给用户的简短中文结论),"
    "structuredResult:{"
    "mainReasons(string[]), gmvImpact(string), attribution(string),"
    "suggestions(string[]), evidence(array of {metricName,value,comparePeriod,changeDesc}),"
    "canCreateTask(boolean)}"
    "结论必须优先依据 toolResults 中的真实数据，禁止编造指标。"
)


async def run_assistant_chat(
    settings: Settings,
    llm: LlmClient,
    orchestrator: Orchestrator,
    scene_code: str,
    payload: dict[str, Any],
) -> dict[str, Any]:
    orchestrator.assert_assistant_scene(scene_code)
    planned = orchestrator.plan_tools(scene_code)
    tool_results = await _execute_tools(settings, planned, payload)
    question = str(payload.get("question") or payload.get("content") or "").strip()

    prompt = (
        f"sceneCode={scene_code}\n"
        f"question={question}\n"
        f"toolResults={json.dumps(_compact_tools(tool_results), ensure_ascii=False)}"
    )
    llm_result = await llm.complete(prompt, system=ASSISTANT_SYSTEM)
    content_raw = str(llm_result.get("content") or "")
    mode = str(llm_result.get("mode") or "mock")

    if mode == "mock" or content_raw.startswith("[MOCK LLM]"):
        parsed = _mock_reply(scene_code, question, tool_results)
        mode = "mock"
    else:
        parsed = _parse_reply_json(content_raw)
        if parsed is None:
            parsed = _mock_reply(scene_code, question, tool_results)
            mode = "mock_fallback"

    structured = _normalize_structured(parsed.get("structuredResult"), tool_results)
    content = str(parsed.get("content") or "").strip() or _content_from_structured(structured)

    return {
        "status": "ok",
        "sceneCode": scene_code,
        "plannedTools": planned,
        "toolResults": tool_results,
        "content": content,
        "structuredResult": structured,
        "llm": {
            "mode": mode,
            "model": llm_result.get("model"),
        },
        "message": "assistant reply generated",
    }


async def _execute_tools(
    settings: Settings,
    planned: list[str],
    payload: dict[str, Any],
) -> dict[str, Any]:
    results: dict[str, Any] = {}
    product_id = payload.get("productId") or payload.get("product_id")
    product_id_int = int(product_id) if product_id is not None else None

    for name in planned:
        try:
            if name == "get_sales":
                results[name] = {
                    "status": "ok",
                    "data": await nest_client.fetch_sales(
                        settings, product_id=product_id_int
                    ),
                }
            elif name == "get_orders":
                results[name] = {
                    "status": "ok",
                    "data": await nest_client.fetch_orders(settings),
                }
            elif name == "get_traffic":
                results[name] = {
                    "status": "ok",
                    "data": await nest_client.fetch_traffic(
                        settings, product_id=product_id_int
                    ),
                }
            elif name == "get_product":
                if product_id_int is None:
                    results[name] = {"status": "skipped", "reason": "productId missing"}
                else:
                    results[name] = {
                        "status": "ok",
                        "data": await nest_client.fetch_product(settings, product_id_int),
                    }
            else:
                # analyze_product / generate_* 等后续任务落地
                results[name] = {"status": "skipped", "reason": "tool not wired yet"}
        except Exception as exc:  # noqa: BLE001
            results[name] = {"status": "error", "message": str(exc)}
    return results


def _compact_tools(tool_results: dict[str, Any]) -> dict[str, Any]:
    compact: dict[str, Any] = {}
    for name, result in tool_results.items():
        if not isinstance(result, dict):
            compact[name] = result
            continue
        if result.get("status") != "ok":
            compact[name] = result
            continue
        data = result.get("data")
        if isinstance(data, dict) and "list" in data:
            rows = data.get("list") or []
            compact[name] = {
                "status": "ok",
                "rowCount": len(rows),
                "dataUpdatedAt": data.get("dataUpdatedAt"),
                "sample": rows[:5],
                "totals": _sum_numeric_rows(rows),
            }
        else:
            compact[name] = {"status": "ok", "data": data}
    return compact


def _sum_numeric_rows(rows: list[Any]) -> dict[str, float]:
    totals: dict[str, float] = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        for key, value in row.items():
            if isinstance(value, (int, float)) and key != "statDate":
                totals[key] = totals.get(key, 0.0) + float(value)
    return totals


def _mock_reply(
    scene_code: str,
    question: str,
    tool_results: dict[str, Any],
) -> dict[str, Any]:
    sales = tool_results.get("get_sales") or {}
    orders = tool_results.get("get_orders") or {}
    traffic = tool_results.get("get_traffic") or {}

    sales_data = sales.get("data") if isinstance(sales, dict) else None
    order_data = orders.get("data") if isinstance(orders, dict) else None
    traffic_data = traffic.get("data") if isinstance(traffic, dict) else None

    sales_list = (sales_data or {}).get("list") if isinstance(sales_data, dict) else []
    order_list = (order_data or {}).get("list") if isinstance(order_data, dict) else []
    traffic_list = (traffic_data or {}).get("list") if isinstance(traffic_data, dict) else []

    gmv_total = sum(float(r.get("gmvCent") or 0) for r in sales_list if isinstance(r, dict))
    order_total = sum(
        float(r.get("orderCount") or 0) for r in order_list if isinstance(r, dict)
    )
    traffic_total = sum(
        float(r.get("searchTraffic") or r.get("uv") or r.get("pv") or 0)
        for r in traffic_list
        if isinstance(r, dict)
    )

    # 按日序列粗略看首尾变化
    gmv_change_desc = "近 7 日合计"
    if len(sales_list) >= 2:
        first = float(sales_list[-1].get("gmvCent") or 0)
        last = float(sales_list[0].get("gmvCent") or 0)
        if first > 0:
            pct = (last - first) / first * 100
            gmv_change_desc = f"区间首末日 GMV 变化约 {pct:+.1f}%"
        elif last > first:
            gmv_change_desc = "区间末 GMV 高于期初"

    has_data = bool(sales_list or order_list or traffic_list)
    if not has_data:
        structured = {
            "mainReasons": ["近 7 日销售/订单/流量数据不足或未同步"],
            "gmvImpact": "暂无法量化",
            "attribution": "当前库内缺少可分析的经营日数据，建议先完成平台同步后再提问。",
            "suggestions": ["触发平台数据同步", "确认连接状态与同步任务成功"],
            "evidence": [
                {
                    "metricName": "sales_rows",
                    "value": "0",
                    "comparePeriod": "7d",
                    "changeDesc": "无销售日统计",
                }
            ],
            "canCreateTask": True,
        }
        content = "近 7 日经营数据不足，暂无法做可靠归因。请先同步平台数据后重试。"
    else:
        gmv_yuan = gmv_total / 100.0
        structured = {
            "mainReasons": [
                "近期 GMV 与订单波动需结合流量与转化一起看",
                "头部商品与流量渠道贡献可能不均衡",
            ],
            "gmvImpact": f"近 7 日 GMV 约 ¥{gmv_yuan:,.0f}（{gmv_change_desc}）",
            "attribution": (
                f"针对「{question or scene_code}」：近 7 日订单约 {order_total:.0f} 单，"
                f"流量相关合计约 {traffic_total:.0f}。建议优先核对转化与主推商品。"
            ),
            "suggestions": [
                "复盘 GMV 下滑日的流量与转化",
                "对贡献最大的 3 个 SKU 做诊断",
                "检查促销与主图是否在波动日有变更",
            ],
            "evidence": [
                {
                    "metricName": "gmvCent",
                    "value": str(int(gmv_total)),
                    "comparePeriod": "7d",
                    "changeDesc": gmv_change_desc,
                },
                {
                    "metricName": "orderCount",
                    "value": str(int(order_total)),
                    "comparePeriod": "7d",
                    "changeDesc": "区间合计",
                },
            ],
            "canCreateTask": True,
        }
        content = structured["attribution"]

    # 工具错误时附加说明
    errors = [
        f"{name}:{result.get('message')}"
        for name, result in tool_results.items()
        if isinstance(result, dict) and result.get("status") == "error"
    ]
    if errors:
        content += f"（部分数据工具失败：{'; '.join(errors)}，结论可能不完整，可重试）"

    return {"content": content, "structuredResult": structured}


def _parse_reply_json(content: str) -> dict[str, Any] | None:
    text = content.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", text)
        if not match:
            return None
        try:
            data = json.loads(match.group(0))
        except json.JSONDecodeError:
            return None
    return data if isinstance(data, dict) else None


def _normalize_structured(
    value: Any,
    tool_results: dict[str, Any],
) -> dict[str, Any]:
    if not isinstance(value, dict):
        return _mock_reply("free_text", "", tool_results)["structuredResult"]
    evidence = value.get("evidence")
    if not isinstance(evidence, list):
        evidence = []
    return {
        "mainReasons": [str(x).strip() for x in (value.get("mainReasons") or []) if str(x).strip()],
        "gmvImpact": str(value.get("gmvImpact") or "暂无量化影响").strip(),
        "attribution": str(value.get("attribution") or "").strip() or "暂无归因说明",
        "suggestions": [str(x).strip() for x in (value.get("suggestions") or []) if str(x).strip()],
        "evidence": [item for item in evidence if isinstance(item, dict)],
        "canCreateTask": bool(value.get("canCreateTask", True)),
    }


def _content_from_structured(structured: dict[str, Any]) -> str:
    parts = [
        structured.get("attribution"),
        f"影响：{structured.get('gmvImpact')}" if structured.get("gmvImpact") else "",
    ]
    reasons = structured.get("mainReasons") or []
    if reasons:
        parts.append("主要原因：" + "；".join(reasons))
    suggestions = structured.get("suggestions") or []
    if suggestions:
        parts.append("建议：" + "；".join(suggestions))
    return "\n".join([p for p in parts if p])
