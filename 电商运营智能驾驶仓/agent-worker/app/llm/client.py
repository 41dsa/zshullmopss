from typing import Any

import httpx

from app.config import Settings


class LlmClient:
    """可切换 mock / http 的 LLM 客户端；生产使用 http + 托管模型。"""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def complete(self, prompt: str, *, system: str | None = None) -> dict[str, Any]:
        if self.settings.llm_mode.lower() == "mock" or not self.settings.llm_api_key:
            return {
                "mode": "mock",
                "model": self.settings.llm_model,
                "content": f"[MOCK LLM] received prompt length={len(prompt)}",
                "system": system,
            }

        headers = {
            "Authorization": f"Bearer {self.settings.llm_api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.settings.llm_model,
            "temperature": self.settings.llm_temperature,
            "messages": [
                *([{"role": "system", "content": system}] if system else []),
                {"role": "user", "content": prompt},
            ],
        }
        async with httpx.AsyncClient(timeout=self.settings.llm_timeout_seconds) as client:
            response = await client.post(
                f"{self.settings.llm_base_url.rstrip('/')}/chat/completions",
                headers=headers,
                json=payload,
            )
            response.raise_for_status()
            data = response.json()
            content = data["choices"][0]["message"]["content"]
            return {"mode": "http", "model": self.settings.llm_model, "content": content, "raw": data}
