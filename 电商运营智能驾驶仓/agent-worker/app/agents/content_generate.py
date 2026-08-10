"""内容生成：拉商品 → LLM → title / selling_point / video_script。"""

from __future__ import annotations

import json
import re
from typing import Any

from app.config import Settings
from app.llm.client import LlmClient
from app.tools.nest_client import fetch_product

# 与 Nest 常量对齐
TITLE_CANDIDATE_COUNT = 3
SELLING_POINT_COUNT = 5
VIDEO_SCRIPT_SEGMENTS = (
    ("0-3", "开场钩子"),
    ("3-10", "卖点展示"),
    ("10-15", "转化收口"),
)

TITLE_SYSTEM = (
    "你是电商商品标题文案助手。只输出一个 JSON 对象，不要 Markdown。"
    f"字段：titles(string[]，恰好 {TITLE_CANDIDATE_COUNT} 条中文标题候选)。"
    "要求：突出卖点、可读、适合电商列表；禁止虚假功效与极限词；不要编号前缀。"
)

SELLING_POINT_SYSTEM = (
    "你是电商商品卖点文案助手。只输出一个 JSON 对象，不要 Markdown。"
    f"字段：sellingPoints(string[]，恰好 {SELLING_POINT_COUNT} 条核心卖点)。"
    "要求：每条简洁有力（约 6–20 字）、可直接用于详情/主图角标；禁止虚假功效与极限词；不要编号前缀。"
)

VIDEO_SCRIPT_SYSTEM = (
    "你是电商短视频脚本助手。只输出一个 JSON 对象，不要 Markdown。"
    "字段：segments(array，恰好 3 项)。"
    "每项：timeRange(string，必须是 0-3 / 3-10 / 10-15 之一)、script(string，口播/画面说明)。"
    "结构：0-3 开场钩子、3-10 卖点展示、10-15 转化收口；总时长约 15 秒；禁止虚假功效与极限词。"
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

    if content_type not in ("title", "selling_point", "video_script"):
        return {
            "status": "error",
            "message": (
                f"暂不支持 contentType={content_type}，"
                "当前支持 title / selling_point / video_script"
            ),
            "sceneCode": "content",
            "productId": product_id,
        }

    product = await fetch_product(settings, product_id)

    if content_type == "title":
        return await _generate_titles(llm, product_id, product)
    if content_type == "selling_point":
        return await _generate_selling_points(llm, product_id, product)
    return await _generate_video_script(llm, product_id, product)


async def _generate_titles(
    llm: LlmClient,
    product_id: int,
    product: dict[str, Any],
) -> dict[str, Any]:
    prompt = _build_product_prompt(
        product,
        f"请为以下商品生成恰好 {TITLE_CANDIDATE_COUNT} 条电商标题候选 JSON。",
    )
    llm_result = await llm.complete(prompt, system=TITLE_SYSTEM)
    content = str(llm_result.get("content") or "")
    mode = str(llm_result.get("mode") or "mock")

    if mode == "mock" or content.startswith("[MOCK LLM]"):
        titles = _mock_titles(product)
    else:
        titles = _parse_string_list_json(content, "titles")
        if titles is None or len(titles) < TITLE_CANDIDATE_COUNT:
            titles = _mock_titles(product)
            mode = "mock_fallback"

    return {
        "status": "ok",
        "sceneCode": "content",
        "productId": product_id,
        "productName": product.get("productName"),
        "contentType": "title",
        "titles": titles[:TITLE_CANDIDATE_COUNT],
        "llm": {"mode": mode, "model": llm_result.get("model")},
        "message": "titles generated",
    }


async def _generate_selling_points(
    llm: LlmClient,
    product_id: int,
    product: dict[str, Any],
) -> dict[str, Any]:
    prompt = _build_product_prompt(
        product,
        f"请为以下商品生成恰好 {SELLING_POINT_COUNT} 条核心卖点 JSON。",
    )
    llm_result = await llm.complete(prompt, system=SELLING_POINT_SYSTEM)
    content = str(llm_result.get("content") or "")
    mode = str(llm_result.get("mode") or "mock")

    if mode == "mock" or content.startswith("[MOCK LLM]"):
        points = _mock_selling_points(product)
    else:
        points = _parse_string_list_json(content, "sellingPoints")
        if points is None or len(points) < SELLING_POINT_COUNT:
            points = _mock_selling_points(product)
            mode = "mock_fallback"

    return {
        "status": "ok",
        "sceneCode": "content",
        "productId": product_id,
        "productName": product.get("productName"),
        "contentType": "selling_point",
        "sellingPoints": points[:SELLING_POINT_COUNT],
        "llm": {"mode": mode, "model": llm_result.get("model")},
        "message": "selling points generated",
    }


async def _generate_video_script(
    llm: LlmClient,
    product_id: int,
    product: dict[str, Any],
) -> dict[str, Any]:
    prompt = _build_product_prompt(
        product,
        "请为以下商品生成 15 秒短视频脚本 JSON（三段 timeRange：0-3 / 3-10 / 10-15）。",
    )
    llm_result = await llm.complete(prompt, system=VIDEO_SCRIPT_SYSTEM)
    content = str(llm_result.get("content") or "")
    mode = str(llm_result.get("mode") or "mock")

    if mode == "mock" or content.startswith("[MOCK LLM]"):
        segments = _mock_video_segments(product)
    else:
        segments = _parse_video_segments_json(content)
        if segments is None:
            segments = _mock_video_segments(product)
            mode = "mock_fallback"

    return {
        "status": "ok",
        "sceneCode": "content",
        "productId": product_id,
        "productName": product.get("productName"),
        "contentType": "video_script",
        "segments": segments,
        "llm": {"mode": mode, "model": llm_result.get("model")},
        "message": "video script generated",
    }


def _build_product_prompt(product: dict[str, Any], instruction: str) -> str:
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
    return f"{instruction}\n{json.dumps(payload, ensure_ascii=False)}"


def _mock_titles(product: dict[str, Any]) -> list[str]:
    name = str(product.get("productName") or f"商品#{product.get('id')}")
    category = str(product.get("categoryName") or "精选好物")
    return [
        f"{name}｜{category}热销款 品质之选",
        f"【爆款推荐】{name} 高性价比 现货速发",
        f"{name} 多场景适用 口碑优选",
    ]


def _mock_selling_points(product: dict[str, Any]) -> list[str]:
    name = str(product.get("productName") or f"商品#{product.get('id')}")
    category = str(product.get("categoryName") or "日常好物")
    return [
        f"{category}场景适配",
        "材质舒适耐用",
        "做工细节扎实",
        f"{name}口碑优选",
        "发货及时售后有保障",
    ]


def _mock_video_segments(product: dict[str, Any]) -> list[dict[str, str]]:
    name = str(product.get("productName") or f"商品#{product.get('id')}")
    category = str(product.get("categoryName") or "好物")
    return [
        {
            "timeRange": "0-3",
            "script": f"画面特写{name}，口播：还在为{category}发愁？看这里。",
        },
        {
            "timeRange": "3-10",
            "script": f"展示核心卖点与使用场景，口播：{name}，材质扎实、日常好用。",
        },
        {
            "timeRange": "10-15",
            "script": "收口引导下单：库存有限，点击下方马上带回家。",
        },
    ]


def _parse_string_list_json(content: str, field: str) -> list[str] | None:
    data = _parse_json_object(content)
    if data is None:
        return None
    values = data.get(field)
    if not isinstance(values, list):
        return None
    cleaned = [str(x).strip() for x in values if str(x).strip()]
    return cleaned if cleaned else None


def _parse_video_segments_json(content: str) -> list[dict[str, str]] | None:
    data = _parse_json_object(content)
    if data is None:
        return None
    values = data.get("segments")
    if not isinstance(values, list):
        return None

    by_range: dict[str, str] = {}
    for item in values:
        if not isinstance(item, dict):
            continue
        time_range = _normalize_time_range(item.get("timeRange") or item.get("time_range"))
        script = str(item.get("script") or item.get("text") or "").strip()
        if time_range and script:
            by_range[time_range] = script

    segments: list[dict[str, str]] = []
    for time_range, _label in VIDEO_SCRIPT_SEGMENTS:
        script = by_range.get(time_range)
        if not script:
            return None
        segments.append({"timeRange": time_range, "script": script})
    return segments


def _normalize_time_range(value: Any) -> str | None:
    raw = (
        str(value or "")
        .strip()
        .replace("秒", "")
        .replace("–", "-")
        .replace("—", "-")
        .replace(" ", "")
    )
    if raw in ("0-3", "0~3"):
        return "0-3"
    if raw in ("3-10", "3~10"):
        return "3-10"
    if raw in ("10-15", "10~15"):
        return "10-15"
    return None


def _parse_json_object(content: str) -> dict[str, Any] | None:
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
    return data if isinstance(data, dict) else None
