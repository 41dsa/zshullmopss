"""基于诊断报告生成可预览的优化方案（结构化 JSON）。"""

from __future__ import annotations

import json
import re
from typing import Any

from app.config import Settings
from app.llm.client import LlmClient
from app.tools.nest_client import fetch_product

OPTIMIZE_SYSTEM = (
    "你是电商运营优化方案助手。只输出一个 JSON 对象，不要 Markdown，不要额外说明。"
    "字段：planTitle(string), summary(string), "
    "actions(array of {title,detail,ownerHint,priority,requiresConfirm,stepTemplateCode}), expectedEffect(string)。"
    "priority 仅允许 high|medium|low；actions 至少 1 条，建议 2～5 条。"
    "涉及标题/主图/价格/详情等平台改动时 requiresConfirm=true，并尽量给 stepTemplateCode（如 title/main_image/price/detail）。"
)


async def optimize_from_diagnosis(
    settings: Settings,
    llm: LlmClient,
    payload: dict[str, Any],
) -> dict[str, Any]:
    product_id = int(payload.get("productId") or payload.get("product_id") or 0)
    if product_id <= 0:
        raise ValueError("productId required")

    diagnosis = payload.get("diagnosis") if isinstance(payload.get("diagnosis"), dict) else {}
    product = await fetch_product(settings, product_id)
    prompt = _build_prompt(product, diagnosis)
    llm_result = await llm.complete(prompt, system=OPTIMIZE_SYSTEM)
    content = str(llm_result.get("content") or "")
    mode = str(llm_result.get("mode") or "mock")

    if mode == "mock" or content.startswith("[MOCK LLM]"):
        plan = _mock_plan(product, diagnosis)
    else:
        plan = _parse_plan_json(content)
        if plan is None:
            plan = _mock_plan(product, diagnosis)
            mode = "mock_fallback"

    _assert_plan(plan)
    return {
        "status": "ok",
        "sceneCode": "optimize",
        "productId": product_id,
        "productName": product.get("productName"),
        "plan": plan,
        "llm": {
            "mode": mode,
            "model": llm_result.get("model"),
        },
        "message": "optimization plan generated",
    }


def _build_prompt(product: dict[str, Any], diagnosis: dict[str, Any]) -> str:
    payload = {
        "productId": product.get("id"),
        "productName": product.get("productName"),
        "categoryName": product.get("categoryName"),
        "diagnosis": {
            "problem": diagnosis.get("problem"),
            "reasons": diagnosis.get("reasons") or [],
            "suggestions": diagnosis.get("suggestions") or [],
            "priority": diagnosis.get("priority"),
            "evidence": diagnosis.get("evidence") or [],
        },
    }
    return (
        "请基于以下商品诊断输出可执行优化方案 JSON。\n"
        f"{json.dumps(payload, ensure_ascii=False)}"
    )


def _mock_plan(product: dict[str, Any], diagnosis: dict[str, Any]) -> dict[str, Any]:
    name = str(product.get("productName") or f"商品#{product.get('id')}")
    problem = str(diagnosis.get("problem") or "经营表现待优化").strip()
    suggestions = _as_str_list(diagnosis.get("suggestions"))
    reasons = _as_str_list(diagnosis.get("reasons"))
    priority = str(diagnosis.get("priority") or "medium").lower()
    if priority not in {"high", "medium", "low"}:
        priority = "medium"

    actions: list[dict[str, str]] = []
    if suggestions:
        for index, suggestion in enumerate(suggestions[:5], start=1):
            title = f"行动 {index}"
            template, needs_confirm = _infer_template(suggestion)
            actions.append(
                {
                    "title": title,
                    "detail": suggestion,
                    "ownerHint": "运营",
                    "priority": priority if index == 1 else "medium",
                    "requiresConfirm": "true" if needs_confirm else "false",
                    "stepTemplateCode": template,
                }
            )
    else:
        actions = [
            {
                "title": "复核诊断结论",
                "detail": "对照近 7 日销售/流量/转化，确认问题是否仍成立",
                "ownerHint": "运营",
                "priority": "high",
                "requiresConfirm": "false",
                "stepTemplateCode": "review",
            },
            {
                "title": "制定一周优化动作",
                "detail": "围绕主图、标题、促销择一优先落地并复盘",
                "ownerHint": "运营",
                "priority": "medium",
                "requiresConfirm": "true",
                "stepTemplateCode": "main_image",
            },
        ]

    return {
        "planTitle": f"{name} 优化方案",
        "summary": f"针对「{problem[:80]}」制定可执行动作，优先落实诊断建议。",
        "actions": actions,
        "expectedEffect": (
            "一周内改善转化或流量匹配度；"
            + (" 关注：" + "、".join(reasons[:2]) if reasons else "持续跟踪核心指标")
        ),
        "sourceSuggestions": suggestions,
    }


def _parse_plan_json(content: str) -> dict[str, Any] | None:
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

    actions_raw = data.get("actions")
    actions: list[dict[str, str]] = []
    if isinstance(actions_raw, list):
        for item in actions_raw:
            if not isinstance(item, dict):
                continue
            title = str(item.get("title") or "").strip()
            detail = str(item.get("detail") or "").strip()
            if not title and not detail:
                continue
            actions.append(
                {
                    "title": title or "行动项",
                    "detail": detail or title,
                    "ownerHint": str(item.get("ownerHint") or "运营").strip() or "运营",
                    "priority": _normalize_priority(item.get("priority")),
                    "requiresConfirm": "true" if _as_bool(item.get("requiresConfirm")) or _needs_confirm(f"{title}{detail}") else "false",
                    "stepTemplateCode": str(item.get("stepTemplateCode") or _infer_template(f"{title}{detail}")[0] or "").strip(),
                }
            )

    plan_title = str(data.get("planTitle") or "").strip()
    summary = str(data.get("summary") or "").strip()
    expected = str(data.get("expectedEffect") or "").strip()
    if not plan_title or not actions:
        return None
    return {
        "planTitle": plan_title[:256],
        "summary": summary,
        "actions": actions,
        "expectedEffect": expected,
        "sourceSuggestions": _as_str_list(data.get("sourceSuggestions")),
    }


def _as_str_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip() for item in value if str(item).strip()]


def _as_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    return str(value or "").strip().lower() in {"1", "true", "yes", "y"}


def _needs_confirm(text: str) -> bool:
    return bool(re.search(r"标题|主图|价格|调价|详情|上架|下架", text or ""))


def _infer_template(text: str) -> tuple[str, bool]:
    lower = text or ""
    if re.search(r"主图", lower):
        return "main_image", True
    if re.search(r"标题", lower):
        return "title", True
    if re.search(r"价格|调价", lower):
        return "price", True
    if re.search(r"详情", lower):
        return "detail", True
    return "", _needs_confirm(lower)


def _normalize_priority(value: Any) -> str:
    normalized = str(value or "medium").lower()
    if normalized in {"high", "medium", "low"}:
        return normalized
    return "medium"


def _assert_plan(plan: dict[str, Any]) -> None:
    assert plan.get("planTitle"), "plan.planTitle required"
    assert isinstance(plan.get("actions"), list) and len(plan["actions"]) > 0, "actions required"
