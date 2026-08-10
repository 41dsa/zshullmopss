"""调用 Nest 只读数据 API（内部 Token）。"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any
from urllib.parse import urlencode

import httpx

from app.config import Settings

DEFAULT_LOOKBACK_DAYS = 7


def default_date_range() -> tuple[str, str]:
    end = date.today()
    start = end - timedelta(days=DEFAULT_LOOKBACK_DAYS - 1)
    return start.isoformat(), end.isoformat()


async def _get_data(settings: Settings, path: str, params: dict[str, Any] | None = None) -> Any:
    query = f"?{urlencode(params)}" if params else ""
    url = f"{settings.nest_api_base_url.rstrip('/')}/{path.lstrip('/')}{query}"
    headers = {"x-internal-token": settings.nest_internal_token}
    async with httpx.AsyncClient(timeout=20.0) as client:
        response = await client.get(url, headers=headers)
        response.raise_for_status()
        envelope = response.json()
        if isinstance(envelope, dict) and "data" in envelope:
            return envelope["data"]
        return envelope


async def fetch_product(settings: Settings, product_id: int) -> dict[str, Any]:
    return await _get_data(settings, f"data/products/{product_id}")


async def fetch_ai_runtime(settings: Settings) -> dict[str, Any]:
    """内部拉取明文 LLM 运行时配置（含 apiKey）。"""
    return await _get_data(settings, "settings/ai-config/runtime")


async def fetch_sales(
    settings: Settings,
    *,
    start_date: str | None = None,
    end_date: str | None = None,
    product_id: int | None = None,
) -> dict[str, Any]:
    start, end = start_date, end_date
    if not start or not end:
        start, end = default_date_range()
    params: dict[str, Any] = {"startDate": start, "endDate": end}
    if product_id is not None:
        params["productId"] = product_id
    return await _get_data(settings, "data/sales", params)


async def fetch_orders(
    settings: Settings,
    *,
    start_date: str | None = None,
    end_date: str | None = None,
) -> dict[str, Any]:
    start, end = start_date, end_date
    if not start or not end:
        start, end = default_date_range()
    return await _get_data(
        settings,
        "data/orders",
        {"startDate": start, "endDate": end},
    )


async def fetch_traffic(
    settings: Settings,
    *,
    start_date: str | None = None,
    end_date: str | None = None,
    product_id: int | None = None,
) -> dict[str, Any]:
    start, end = start_date, end_date
    if not start or not end:
        start, end = default_date_range()
    params: dict[str, Any] = {"startDate": start, "endDate": end}
    if product_id is not None:
        params["productId"] = product_id
    return await _get_data(settings, "data/traffic", params)
