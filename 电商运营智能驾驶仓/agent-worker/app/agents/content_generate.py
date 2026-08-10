"""内容生成：拉商品 → LLM → 标题多候选（MVP 仅 title）。"""

from __future__ import annotations

import json
import re
from typing import Any

from app.config import Settings
from app.llm.client import LlmClient
from app.tools.nest_client import fetch_product

# 与 Nest TITLE_CANDIDATE_COUNT 对齐
TITLE_CANDIDATE_COUNT = 3

TITLE_SYSTEM = (
    "你是电商商品标题文案助手。只输出一个 JSON 对象，不要 Markdown。"
    f"字段：titles(string[]，恰好 {TITLE_CANDIDATE_COUNT} 条中文标题候选)。"
    "要求：突出卖点、可读、适合电商列表；禁止虚假功效与极限词；不要编号前缀。"
)


async def generate_content(
    settings: Settings,
    llm: LlmClient,
    payload: dict[str, Any],
) -> dict[str, Any]:
    content_type = str(payload.get("contentType") or payload.get("content_type") or "title")
    product_id_raw = payload.get("productId") or payload.get("product_id")
    if product_id_raw is None:
        return {
            "status": "error",
            "message": "productId required",
            "sceneCode": "content",
        }
    product_id = int(product_id_raw)

    if content_type != "title":
        return {
            "status": "error",
            "message": f"暂不支持 contentType={content_type}，当前仅支持 title",
            "sceneCode": "content",
            "productId": product_id,
        }

    product = await fetch_product(settings, product_id)
    prompt = _build_title_prompt(product)
    llm_result = await llm.complete(prompt, system=TITLE_SYSTEM)
    content = str(llm_result.get("content") or "")
    mode = str(llm_result.get("mode") or "mock")

    if mode == "mock" or content.startswith("[MOCK LLM]"):
        titles = _mock_titles(product)
    else:
        titles = _parse_titles_json(content)
        if titles is None or len(titles) < TITLE_CANDIDATE_COUNT:
            titles = _mock_titles(product)
            mode = "mock_fallback"

    titles = titles[:TITLE_CANDIDATE_COUNT]
    return {
        "status": "ok",
        "sceneCode": "content",
        "productId": product_id,
        "productName": product.get("productName"),
        "contentType": "title",
        "titles": titles,
        "llm": {
            "mode": mode,
            "model": llm_result.get("model"),
        },
        "message": "titles generated",
    }


def _build_title_prompt(product: dict[str, Any]) -> str:
    metrics = product.get("metricsSummary") or {}
    payload = {
        "productId": product.get("id"),
        "productName": product.get("productName"),
        "categoryName": product.get("categoryName"),
        "priceCent": product.get("priceCent"),
        "status": product.get("status"),
        "metricsSummary": {
            "salesQty": metrics.get("salesQty"),
            "conversionRate": metrics.get("conversionRate"),
            "trendFlag": metrics.get("trendFlag"),
        },
    }
    return (
        f"请为以下商品生成恰好 {TITLE_CANDIDATE_COUNT} 条电商标题候选 JSON。\n"
        f"{json.dumps(payload, ensure_ascii=False)}"
    )


def _mock_titles(product: dict[str, Any]) -> list[str]:
    name = str(product.get("productName") or f"商品#{product.get('id')}")
    category = str(product.get("categoryName") or "精选好物")
    return [
        f"{name}｜{category}热销款 品质之选",
        f"【爆款推荐】{name} 高性价比 现货速发",
        f"{name} 多场景适用 口碑优选",
    ]


def _parse_titles_json(content: str) -> list[str] | None:
    text = content.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence:
        text = fence.group(1).strip()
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
    titles = data.get("titles")
    if not isinstance(titles, list):
        return None
    cleaned = [str(x).strip() for x in titles if str(x).strip()]
    return cleaned if cleaned else None
