"""从 Nest 拉取 AI 运行时配置，覆盖 .env 默认值。"""

from __future__ import annotations

import time
from typing import Any

from app.config import Settings
from app.tools.nest_client import fetch_ai_runtime

_CACHE_TTL_SECONDS = 30.0
_cache_at = 0.0
_cache_payload: dict[str, Any] | None = None


async def settings_with_ai_config(base: Settings) -> Settings:
    """合并 Nest ai_config；拉取失败时回退 .env。缓存约 30 秒。"""
    global _cache_at, _cache_payload
    now = time.monotonic()
    runtime = _cache_payload
    if runtime is None or now - _cache_at >= _CACHE_TTL_SECONDS:
        try:
            runtime = await fetch_ai_runtime(base)
            _cache_payload = runtime
            _cache_at = now
        except Exception:
            # Nest 不可达或未配置时沿用环境变量
            return base

    data = base.model_dump()
    mode = str(runtime.get("mode") or "").strip()
    if mode:
        data["llm_mode"] = mode
    model = str(runtime.get("model") or "").strip()
    if model:
        data["llm_model"] = model
    if "temperature" in runtime and runtime["temperature"] is not None:
        try:
            data["llm_temperature"] = float(runtime["temperature"])
        except (TypeError, ValueError):
            pass
    base_url = str(runtime.get("baseUrl") or "").strip()
    if base_url:
        data["llm_base_url"] = base_url
    api_key = str(runtime.get("apiKey") or "").strip()
    if api_key:
        data["llm_api_key"] = api_key
    if "timeoutSeconds" in runtime and runtime["timeoutSeconds"] is not None:
        try:
            data["llm_timeout_seconds"] = float(runtime["timeoutSeconds"])
        except (TypeError, ValueError):
            pass
    return Settings(**data)


def clear_ai_config_cache() -> None:
    global _cache_at, _cache_payload
    _cache_at = 0.0
    _cache_payload = None
