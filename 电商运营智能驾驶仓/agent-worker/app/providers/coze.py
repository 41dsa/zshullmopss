"""Coze / 扣子 Chat Adapter（T4-01 波次 C）。

区域：
- 国内默认 api_base=https://api.coze.cn
- 国际可配 https://api.coze.com
鉴权：PAT（Bearer）；本波不接 OAuth 授权码。
非流式：create → poll retrieve → message list。
"""

from __future__ import annotations

import asyncio
import time
from typing import Any

import httpx

from app.providers.base import (
    ExternalProviderDisabledError,
    SpecialistInvokeRequest,
    SpecialistInvokeResult,
)

_DEFAULT_CN_BASE = "https://api.coze.cn"
_TERMINAL_OK = {"completed"}
_TERMINAL_FAIL = {"failed", "canceled", "cancelled", "requires_action", "required_action"}


class CozeProvider:
    name = "coze"

    async def invoke(self, request: SpecialistInvokeRequest) -> SpecialistInvokeResult:
        cfg = request.provider_config or {}
        api_base = str(
            cfg.get("apiBase")
            or cfg.get("api_base")
            or cfg.get("baseUrl")
            or ""
        ).strip()
        api_key = str(cfg.get("apiKey") or cfg.get("api_key") or cfg.get("token") or "").strip()
        bot_id = str(cfg.get("botId") or cfg.get("bot_id") or "").strip()
        if not api_key:
            raise ExternalProviderDisabledError(
                "coze api key missing; configure external_workflow.coze.api_key "
                "or agent providerConfig.apiKey"
            )
        if not bot_id:
            raise ExternalProviderDisabledError(
                "coze botId missing; set agent providerConfig.botId"
            )
        if not api_base:
            api_base = _DEFAULT_CN_BASE

        timeout = float(cfg.get("timeoutSeconds") or cfg.get("timeout_seconds") or 60)
        poll_interval = float(cfg.get("pollIntervalSeconds") or cfg.get("poll_interval_seconds") or 1.0)
        user = str(cfg.get("user") or f"cockpit-{request.agent_code}").strip()
        conversation_id = str(
            cfg.get("conversationId") or cfg.get("conversation_id") or ""
        ).strip() or None

        started = time.perf_counter()
        create_data = await self._create_chat(
            api_base=api_base,
            api_key=api_key,
            bot_id=bot_id,
            user=user,
            query=request.question,
            conversation_id=conversation_id,
            timeout=min(timeout, 30.0),
        )
        chat = create_data.get("data") if isinstance(create_data.get("data"), dict) else create_data
        if not isinstance(chat, dict):
            raise ExternalProviderDisabledError("coze create chat: unexpected response")
        chat_id = str(chat.get("id") or "").strip()
        conv_id = str(chat.get("conversation_id") or conversation_id or "").strip()
        if not chat_id or not conv_id:
            raise ExternalProviderDisabledError("coze create chat missing id/conversation_id")

        final_chat = await self._poll_until_done(
            api_base=api_base,
            api_key=api_key,
            conversation_id=conv_id,
            chat_id=chat_id,
            timeout=timeout,
            poll_interval=poll_interval,
        )
        status = str(final_chat.get("status") or "").strip().lower()
        if status not in _TERMINAL_OK:
            raise ExternalProviderDisabledError(
                f"coze chat ended with status={status or 'unknown'}"
            )

        messages = await self._list_messages(
            api_base=api_base,
            api_key=api_key,
            conversation_id=conv_id,
            chat_id=chat_id,
            timeout=min(timeout, 30.0),
        )
        content = _extract_answer(messages)
        latency_ms = int((time.perf_counter() - started) * 1000)
        suggestions = _extract_suggestions(content)
        return SpecialistInvokeResult(
            content=content or f"[Coze] empty response for {request.agent_code}",
            priority_action=suggestions[0] if suggestions else None,
            suggestions=suggestions,
            evidence=[],
            provider_meta={
                "provider": "coze",
                "mode": "chat_v3",
                "latencyMs": latency_ms,
                "externalRunId": chat_id,
                "conversationId": conv_id,
                "apiBaseHost": api_base.rstrip("/").split("//")[-1],
            },
        )

    async def _create_chat(
        self,
        *,
        api_base: str,
        api_key: str,
        bot_id: str,
        user: str,
        query: str,
        conversation_id: str | None,
        timeout: float,
    ) -> dict[str, Any]:
        url = f"{api_base.rstrip('/')}/v3/chat"
        payload: dict[str, Any] = {
            "bot_id": bot_id,
            "user_id": user,
            "stream": False,
            "auto_save_history": True,
            "additional_messages": [
                {
                    "role": "user",
                    "content": query,
                    "content_type": "text",
                }
            ],
        }
        if conversation_id:
            payload["conversation_id"] = conversation_id
        return await _request_json("POST", url, api_key, timeout, json_body=payload)

    async def _poll_until_done(
        self,
        *,
        api_base: str,
        api_key: str,
        conversation_id: str,
        chat_id: str,
        timeout: float,
        poll_interval: float,
    ) -> dict[str, Any]:
        deadline = time.perf_counter() + timeout
        last: dict[str, Any] = {}
        while time.perf_counter() < deadline:
            url = (
                f"{api_base.rstrip('/')}/v3/chat/retrieve"
                f"?conversation_id={conversation_id}&chat_id={chat_id}"
            )
            raw = await _request_json("GET", url, api_key, min(timeout, 15.0))
            data = raw.get("data") if isinstance(raw.get("data"), dict) else raw
            if not isinstance(data, dict):
                raise ExternalProviderDisabledError("coze retrieve: unexpected response")
            last = data
            status = str(data.get("status") or "").strip().lower()
            if status in _TERMINAL_OK or status in _TERMINAL_FAIL:
                return data
            await asyncio.sleep(max(0.2, poll_interval))
        raise ExternalProviderDisabledError(
            f"coze poll timeout after {timeout}s; last_status={last.get('status')}"
        )

    async def _list_messages(
        self,
        *,
        api_base: str,
        api_key: str,
        conversation_id: str,
        chat_id: str,
        timeout: float,
    ) -> list[dict[str, Any]]:
        url = (
            f"{api_base.rstrip('/')}/v3/chat/message/list"
            f"?conversation_id={conversation_id}&chat_id={chat_id}"
        )
        raw = await _request_json("GET", url, api_key, timeout)
        data = raw.get("data")
        if isinstance(data, list):
            return [item for item in data if isinstance(item, dict)]
        if isinstance(data, dict) and isinstance(data.get("messages"), list):
            return [item for item in data["messages"] if isinstance(item, dict)]
        return []


async def _request_json(
    method: str,
    url: str,
    api_key: str,
    timeout: float,
    *,
    json_body: dict[str, Any] | None = None,
) -> dict[str, Any]:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
            response = await client.request(method, url, headers=headers, json=json_body)
            if response.status_code >= 400:
                raise ExternalProviderDisabledError(
                    f"coze http {response.status_code}: {response.text[:300]}"
                )
            data = response.json()
            if not isinstance(data, dict):
                raise ExternalProviderDisabledError("coze response is not an object")
            code = data.get("code")
            if code is not None and int(code) != 0:
                raise ExternalProviderDisabledError(
                    f"coze api code={code}: {str(data.get('msg') or '')[:200]}"
                )
            return data
    except httpx.TimeoutException as exc:
        raise ExternalProviderDisabledError(f"coze timeout: {exc}") from exc
    except httpx.HTTPError as exc:
        raise ExternalProviderDisabledError(f"coze http error: {exc}") from exc


def _extract_answer(messages: list[dict[str, Any]]) -> str:
    answers: list[str] = []
    for item in messages:
        msg_type = str(item.get("type") or "").strip().lower()
        role = str(item.get("role") or "").strip().lower()
        content = item.get("content")
        if not isinstance(content, str) or not content.strip():
            continue
        if msg_type == "answer" or (role == "assistant" and msg_type in ("", "answer")):
            answers.append(content.strip())
    if answers:
        return "\n".join(answers)
    # fallback: last assistant-like text
    for item in reversed(messages):
        content = item.get("content")
        if isinstance(content, str) and content.strip():
            return content.strip()
    return ""


def _extract_suggestions(content: str) -> list[str]:
    lines = [line.strip(" -•\t") for line in content.splitlines() if line.strip()]
    suggestions: list[str] = []
    for line in lines:
        if line.startswith(("1.", "2.", "3.", "建议", "优先")):
            suggestions.append(line[:200])
        if len(suggestions) >= 3:
            break
    if not suggestions and content:
        suggestions.append(content[:120])
    return suggestions
