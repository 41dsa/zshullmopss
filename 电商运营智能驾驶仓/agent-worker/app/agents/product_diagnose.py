"""商品诊断：拉数 → LLM → 结构化报告（首页高优摘要可复用）。"""

from __future__ import annotations

import json
import re
from typing import Any

from app.config import Settings
from app.llm.client import LlmClient
from app.tools.nest_client import fetch_product
from app.agents.structured_validator import to_metric_label

DIAGNOSE_SYSTEM = (
    "你是电商运营诊断助手。只输出一个 JSON 对象，不要 Markdown，不要额外说明。"
    "字段：problem(string), reasons(string[]), suggestions(string[]), "
    "priority(high|medium|low), evidence(array of {metricName,value,comparePeriod,changeDesc})."
    "硬性要求：metricName 必须用中文业务名（如 转化率、搜索流量、销量），"
    "禁止 conversionRate/searchTraffic/salesQty 等英文原始字段名。"
)


async def diagnose_product(
    settings: Settings,
    llm: LlmClient,
    product_id: int,
) -> dict[str, Any]:
    product = await fetch_product(settings, product_id)
    prompt = _build_prompt(product)
    llm_result = await llm.complete(prompt, system=DIAGNOSE_SYSTEM)
    content = str(llm_result.get("content") or "")
    mode = str(llm_result.get("mode") or "mock")

    if mode == "mock" or content.startswith("[MOCK LLM]"):
        diagnosis = _mock_diagnosis(product)
    else:
        diagnosis = _parse_diagnosis_json(content)
        if diagnosis is None:
            diagnosis = _mock_diagnosis(product)
            mode = "mock_fallback"

    _assert_diagnosis(diagnosis)
    return {
        "status": "ok",
        "sceneCode": "diagnose",
        "productId": product_id,
        "productName": product.get("productName"),
        "diagnosis": diagnosis,
        "llm": {
            "mode": mode,
            "model": llm_result.get("model"),
        },
        "message": "diagnosis generated",
    }


def _build_prompt(product: dict[str, Any]) -> str:
    metrics = product.get("metricsSummary") or {}
    payload = {
        "productId": product.get("id"),
        "productName": product.get("productName"),
        "categoryName": product.get("categoryName"),
        "priceCent": product.get("priceCent"),
        "status": product.get("status"),
        "metricsSummary": {
            "rangeStart": metrics.get("rangeStart"),
            "rangeEnd": metrics.get("rangeEnd"),
            "salesAmountCent": metrics.get("salesAmountCent"),
            "salesQty": metrics.get("salesQty"),
            "conversionRate": metrics.get("conversionRate"),
            "searchTraffic": metrics.get("searchTraffic"),
            "trendFlag": metrics.get("trendFlag"),
            "metricsMissing": metrics.get("metricsMissing"),
        },
    }
    return (
        "请基于以下商品近况给出经营诊断 JSON。\n"
        f"{json.dumps(payload, ensure_ascii=False)}"
    )


def _mock_diagnosis(product: dict[str, Any]) -> dict[str, Any]:
    name = str(product.get("productName") or f"商品#{product.get('id')}")
    metrics = product.get("metricsSummary") or {}
    conversion = metrics.get("conversionRate")
    sales_qty = metrics.get("salesQty") or 0
    search_traffic = metrics.get("searchTraffic") or 0
    metrics_missing = bool(metrics.get("metricsMissing"))

    if metrics_missing:
        return {
            "problem": f"{name} 近期指标缺失，需优先核对同步与口径",
            "reasons": ["近 7 日商品日统计为空", "同步未覆盖该商品或日期断层"],
            "suggestions": ["触发平台全量同步", "核对商品映射与指标口径"],
            "priority": "high",
            "evidence": [
                {
                    "metricName": "指标缺失",
                    "value": "true",
                    "comparePeriod": "7d",
                    "changeDesc": "无可用日统计",
                }
            ],
        }

    conversion_num = float(conversion) if conversion is not None else 0.0
    if conversion_num > 0 and conversion_num < 0.035:
        problem = f"{name} 转化率偏低（约 {conversion_num:.2%}），存在漏单风险"
        reasons = ["详情页卖点说服力不足", "价格或促销相对竞品弱势"]
        suggestions = ["优化主图与卖点文案", "评估限时优惠或套装带动转化"]
        priority = "high"
    elif search_traffic and sales_qty and search_traffic > max(sales_qty * 40, 1):
        problem = f"{name} 搜索流量与成交未匹配，流量转化效率待提升"
        reasons = ["标题/关键词与流量意图错位", "落地页信息不全导致跳出"]
        suggestions = ["对齐高搜词改标题", "补强详情与短视频脚本"]
        priority = "high"
    else:
        problem = f"{name} 近 7 日表现平稳，建议持续监控毛利与转化波动"
        reasons = ["销量与流量趋势未见显著恶化", "仍需关注竞品价格变动"]
        suggestions = ["保持周度复盘", "对头部 SKU 做一次内容刷新"]
        priority = "medium"

    return {
        "problem": problem,
        "reasons": reasons,
        "suggestions": suggestions,
        "priority": priority,
        "evidence": [
            {
                "metricName": "转化率",
                "value": str(conversion_num),
                "comparePeriod": "7d",
                "changeDesc": "近 7 日转化",
            },
            {
                "metricName": "搜索流量",
                "value": str(search_traffic),
                "comparePeriod": "7d",
                "changeDesc": "近 7 日搜索流量",
            },
            {
                "metricName": "销量",
                "value": str(sales_qty),
                "comparePeriod": "7d",
                "changeDesc": "近 7 日销量",
            },
        ],
    }


def _parse_diagnosis_json(content: str) -> dict[str, Any] | None:
    text = content.strip()
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fenced:
        text = fenced.group(1).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start < 0 or end <= start:
            return None
        try:
            data = json.loads(text[start : end + 1])
        except json.JSONDecodeError:
            return None
    if not isinstance(data, dict):
        return None
    return {
        "problem": str(data.get("problem") or "").strip(),
        "reasons": _as_str_list(data.get("reasons")),
        "suggestions": _as_str_list(data.get("suggestions")),
        "priority": str(data.get("priority") or "medium").lower(),
        "evidence": _as_evidence_list(data.get("evidence")),
    }


def _as_str_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip() for item in value if str(item).strip()]


def _as_evidence_list(value: Any) -> list[dict[str, str]]:
    if not isinstance(value, list):
        return []
    rows: list[dict[str, str]] = []
    for item in value:
        if not isinstance(item, dict):
            continue
        metric = str(item.get("metricName") or "").strip()
        if not metric:
            continue
        rows.append(
            {
                "metricName": to_metric_label(metric),
                "value": str(item.get("value") or ""),
                "comparePeriod": str(item.get("comparePeriod") or ""),
                "changeDesc": str(item.get("changeDesc") or ""),
            }
        )
    return rows


def _assert_diagnosis(diagnosis: dict[str, Any]) -> None:
    assert diagnosis.get("problem"), "diagnosis.problem required"
    assert diagnosis.get("priority") in {"high", "medium", "low"}, "invalid priority"
    assert isinstance(diagnosis.get("reasons"), list), "reasons must be list"
    assert isinstance(diagnosis.get("suggestions"), list), "suggestions must be list"
