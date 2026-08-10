"""调用 Nest 只读数据 API（内部 Token）。"""

from __future__ import annotations

from typing import Any

import httpx

from app.config import Settings


async def fetch_product(settings: Settings, product_id: int) -> dict[str, Any]:
    url = f"{settings.nest_api_base_url.rstrip('/')}/data/products/{product_id}"
    headers = {"x-internal-token": settings.nest_internal_token}
    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.get(url, headers=headers)
        response.raise_for_status()
        envelope = response.json()
        if isinstance(envelope, dict) and "data" in envelope:
            return envelope["data"]
        return envelope
