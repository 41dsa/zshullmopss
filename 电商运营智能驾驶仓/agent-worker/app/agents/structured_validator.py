"""
助手 structuredResult 输出校验器。

规则（与 Nest structured-result.ts 对齐）：
1. evidence 至少一条，且每条含 metricName + value；
2. 校验失败则 structureStatus=degraded，structuredResult 置空，禁止无依据结论冒充已验证；
3. 若 LLM 漏写 evidence，优先用 Tool 汇总补齐；仍无数据则降级。
"""

from __future__ import annotations

from typing import Any

# 技术字段名 → 中文业务名（展示禁止直接暴露变量名）
_METRIC_LABELS: dict[str, str] = {
    "gmvCent": "成交额（GMV）",
    "gmv": "成交额（GMV）",
    "GMV": "成交额（GMV）",
    "salesAmountCent": "销售额",
    "sales_amount_cent": "销售额",
    "sales_rows": "销售日数据条数",
    "orderCount": "订单量",
    "order_count": "订单量",
    "avgOrderValueCent": "客单价",
    "aov": "客单价",
    "uv": "访客数（UV）",
    "pv": "浏览量（PV）",
    "searchTraffic": "搜索流量",
    "search_traffic": "搜索流量",
    "clickCount": "点击量",
    "click_rate": "点击率",
    "clickRate": "点击率",
    "conversion_rate": "转化率",
    "conversionRate": "转化率",
    "grossProfitCent": "毛利",
    "productSalesQty": "销量",
    "sales_qty": "销量",
    "salesQty": "销量",
    "metricsMissing": "指标缺失",
    "metrics_missing": "指标缺失",
    "trendFlag": "趋势",
    "trend_flag": "趋势",
    "aiScore": "AI 评分",
    "ai_score": "AI 评分",
    "priceCent": "价格",
    "price_cent": "价格",
}


def to_metric_label(metric_name: str) -> str:
    key = metric_name.strip()
    if not key:
        return key
    if key in _METRIC_LABELS:
        return _METRIC_LABELS[key]
    # 已含中文视为业务名
    if any("\u4e00" <= ch <= "\u9fff" for ch in key):
        return key
    return key


def validate_and_enrich_structured(
    structured: Any,
    tool_results: dict[str, Any],
) -> dict[str, Any]:
    """
    返回：
    {
      "structureStatus": "ok" | "degraded" | "none",
      "structuredResult": dict | None,
      "degradeReason": str | None,
    }
    """
    if not isinstance(structured, dict):
        # 尝试从 Tool 构造最低完备结构
        injected = _evidence_from_tools(tool_results)
        if not injected:
            return {
                "structureStatus": "none",
                "structuredResult": None,
                "degradeReason": None,
            }
        structured = {
            "mainReasons": ["基于近 7 日经营数据的规则归因"],
            "gmvImpact": "见数据依据",
            "attribution": "已根据工具数据生成简要结论",
            "suggestions": ["继续追问以细化分析"],
            "evidence": injected,
            "canCreateTask": True,
        }

    evidence = _normalize_evidence(structured.get("evidence"))
    if not evidence:
        # LLM 未给依据时，用 Tool 数据补齐
        evidence = _evidence_from_tools(tool_results)

    main_reasons = _string_list(structured.get("mainReasons"))
    suggestions = _string_list(structured.get("suggestions"))
    gmv_impact = str(structured.get("gmvImpact") or "").strip()
    attribution = str(structured.get("attribution") or "").strip()
    has_text = bool(main_reasons or suggestions or gmv_impact or attribution)

    if not has_text and not evidence:
        return {
            "structureStatus": "none",
            "structuredResult": None,
            "degradeReason": None,
        }

    if not evidence:
        return {
            "structureStatus": "degraded",
            "structuredResult": None,
            "degradeReason": "缺少数据依据(evidence)，已降级为纯文本，禁止无依据结论冒充已验证",
        }

    return {
        "structureStatus": "ok",
        "structuredResult": {
            "mainReasons": main_reasons,
            "gmvImpact": gmv_impact or "暂无量化影响",
            "attribution": attribution or "暂无归因说明",
            "suggestions": suggestions,
            "evidence": evidence,
            "canCreateTask": bool(structured.get("canCreateTask", bool(suggestions))),
        },
        "degradeReason": None,
    }


def _normalize_evidence(value: Any) -> list[dict[str, str]]:
    if not isinstance(value, list):
        return []
    items: list[dict[str, str]] = []
    for row in value:
        if not isinstance(row, dict):
            continue
        metric = str(row.get("metricName") or "").strip()
        raw_value = row.get("value")
        if not metric or raw_value is None or str(raw_value).strip() == "":
            continue
        items.append(
            {
                "metricName": to_metric_label(metric),
                "value": str(raw_value),
                "comparePeriod": str(row.get("comparePeriod") or "").strip() or "n/a",
                "changeDesc": str(row.get("changeDesc") or "").strip(),
            }
        )
    return items


def _evidence_from_tools(tool_results: dict[str, Any]) -> list[dict[str, str]]:
    """从 get_sales / get_orders / get_traffic 汇总构造 evidence（指标用中文名）。"""
    evidence: list[dict[str, str]] = []

    sales = _tool_data(tool_results, "get_sales")
    if sales is not None:
        rows = sales.get("list") if isinstance(sales, dict) else None
        if isinstance(rows, list) and rows:
            gmv = sum(float(r.get("gmvCent") or 0) for r in rows if isinstance(r, dict))
            evidence.append(
                {
                    "metricName": "成交额（GMV）",
                    "value": str(int(gmv)),
                    "comparePeriod": "7d",
                    "changeDesc": f"近 {len(rows)} 日合计",
                }
            )
        else:
            evidence.append(
                {
                    "metricName": "销售日数据条数",
                    "value": "0",
                    "comparePeriod": "7d",
                    "changeDesc": "无销售日统计",
                }
            )

    orders = _tool_data(tool_results, "get_orders")
    if orders is not None:
        rows = orders.get("list") if isinstance(orders, dict) else None
        if isinstance(rows, list) and rows:
            count = sum(float(r.get("orderCount") or 0) for r in rows if isinstance(r, dict))
            evidence.append(
                {
                    "metricName": "订单量",
                    "value": str(int(count)),
                    "comparePeriod": "7d",
                    "changeDesc": "区间合计",
                }
            )

    traffic = _tool_data(tool_results, "get_traffic")
    if traffic is not None:
        rows = traffic.get("list") if isinstance(traffic, dict) else None
        if isinstance(rows, list) and rows:
            search = sum(
                float(r.get("searchTraffic") or r.get("pv") or 0)
                for r in rows
                if isinstance(r, dict)
            )
            evidence.append(
                {
                    "metricName": "搜索流量",
                    "value": str(int(search)),
                    "comparePeriod": "7d",
                    "changeDesc": "区间合计",
                }
            )

    return evidence


def _tool_data(tool_results: dict[str, Any], name: str) -> Any | None:
    result = tool_results.get(name)
    if not isinstance(result, dict):
        return None
    if result.get("status") != "ok":
        return None
    return result.get("data")


def _string_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(x).strip() for x in value if str(x).strip()]
