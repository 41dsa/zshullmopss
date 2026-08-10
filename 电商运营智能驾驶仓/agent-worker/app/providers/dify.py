"""Dify Chat / Workflow Adapter —— 无感约定接入。

驾舱侧只选应用（API Key）与模式；不配入参映射。
- Chat：固定 POST /chat-messages，问题写入标准 query
- Workflow：固定 POST /workflows/run，写入约定 inputs 信封
探测连通优先 GET /parameters（轻量），不跑完整工作流。
"""

from __future__ import annotations

import time
from typing import Any
from urllib.parse import urlparse

import httpx

from app.providers.base import (
    ExternalProviderDisabledError,
    SpecialistInvokeRequest,
    SpecialistInvokeResult,
)

CHAT_PATH = "/chat-messages"
WORKFLOW_PATH = "/workflows/run"
PARAMETERS_PATH = "/parameters"

# Workflow 常含工具/LLM，默认放宽；探测走轻量接口另设短超时
DEFAULT_CHAT_TIMEOUT = 45.0
DEFAULT_WORKFLOW_TIMEOUT = 90.0
PROBE_LIGHT_TIMEOUT = 12.0


class DifyProvider:
    name = "dify"

    async def invoke(self, request: SpecialistInvokeRequest) -> SpecialistInvokeResult:
        cfg = request.provider_config or {}
        api_base, api_key, mode, timeout, user = _resolve_connection(cfg, request.agent_code)
        envelope = _convention_envelope(request)

        started = time.perf_counter()
        if mode == "workflow":
            data = await self._run_workflow(
                api_base=api_base,
                api_key=api_key,
                user=user,
                inputs=envelope,
                timeout=timeout,
            )
        else:
            data = await self._run_chat(
                api_base=api_base,
                api_key=api_key,
                query=request.question or "",
                user=user,
                inputs={},
                timeout=timeout,
            )

        content = _extract_content(data)
        latency_ms = int((time.perf_counter() - started) * 1000)
        suggestions = _extract_suggestions(content)
        return SpecialistInvokeResult(
            content=content or f"[Dify] empty response for {request.agent_code}",
            priority_action=suggestions[0] if suggestions else None,
            suggestions=suggestions,
            evidence=[],
            provider_meta={
                "provider": "dify",
                "mode": mode,
                "latencyMs": latency_ms,
                "path": WORKFLOW_PATH if mode == "workflow" else CHAT_PATH,
                "apiHost": _host_of(api_base),
                "inputKeys": (
                    sorted(envelope.keys()) if mode == "workflow" else []
                ),
                "externalRunId": str(
                    data.get("message_id")
                    or data.get("workflow_run_id")
                    or data.get("task_id")
                    or ""
                ),
            },
        )

    async def probe_light(self, provider_config: dict[str, Any] | None) -> dict[str, Any]:
        """轻量连通：GET /parameters，校验 Base + App Key，不执行工作流。"""
        cfg = provider_config or {}
        api_base, api_key, mode, _, _ = _resolve_connection(cfg, "probe")
        timeout = float(
            cfg.get("probeTimeoutSeconds")
            or cfg.get("probe_timeout_seconds")
            or PROBE_LIGHT_TIMEOUT
        )
        url = f"{api_base.rstrip('/')}{PARAMETERS_PATH}"
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
                response = await client.get(
                    url,
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                )
        except httpx.TimeoutException as exc:
            raise ExternalProviderDisabledError(
                _timeout_hint(api_base, PARAMETERS_PATH, timeout, mode, exc)
            ) from exc
        except httpx.HTTPError as exc:
            raise ExternalProviderDisabledError(
                f"dify http error: {exc}; apiHost={_host_of(api_base)}"
            ) from exc

        latency_ms = int((time.perf_counter() - started) * 1000)
        if response.status_code >= 400:
            body = response.text[:220]
            raise ExternalProviderDisabledError(
                f"dify http {response.status_code}: {body} "
                f"(mode={mode}; apiHost={_host_of(api_base)}; "
                f"请确认 Key 与模式匹配：Chat 应用选 Chat，工作流应用选 Workflow；"
                f"自托管请改 AI 配置里的 API Base)"
            )
        data: Any = {}
        try:
            parsed = response.json()
            if isinstance(parsed, dict):
                data = parsed
        except Exception:  # noqa: BLE001
            data = {}
        return {
            "ok": True,
            "latencyMs": latency_ms,
            "message": f"parameters ok · mode={mode} · host={_host_of(api_base)}",
            "mode": mode,
            "path": PARAMETERS_PATH,
            "apiHost": _host_of(api_base),
            "userInputFormKeys": _parameter_keys(data),
        }

    async def _run_chat(
        self,
        *,
        api_base: str,
        api_key: str,
        query: str,
        user: str,
        inputs: dict[str, Any],
        timeout: float,
    ) -> dict[str, Any]:
        url = f"{api_base.rstrip('/')}{CHAT_PATH}"
        payload = {
            "inputs": inputs,
            "query": query,
            "response_mode": "blocking",
            "user": user,
        }
        return await _post_json(url, api_key, payload, timeout, mode="chat")

    async def _run_workflow(
        self,
        *,
        api_base: str,
        api_key: str,
        user: str,
        inputs: dict[str, Any],
        timeout: float,
    ) -> dict[str, Any]:
        url = f"{api_base.rstrip('/')}{WORKFLOW_PATH}"
        payload: dict[str, Any] = {
            "inputs": inputs,
            "response_mode": "blocking",
            "user": user,
        }
        return await _post_json(url, api_key, payload, timeout, mode="workflow")


def _resolve_connection(
    cfg: dict[str, Any],
    agent_code: str,
) -> tuple[str, str, str, float, str]:
    api_base = str(
        cfg.get("apiBase")
        or cfg.get("api_base")
        or cfg.get("baseUrl")
        or ""
    ).strip()
    api_key = str(cfg.get("apiKey") or cfg.get("api_key") or "").strip()
    if not api_key:
        raise ExternalProviderDisabledError(
            "dify api key missing; configure external_workflow.dify.api_key "
            "or agent providerConfig.apiKey"
        )
    if not api_base:
        api_base = "https://api.dify.ai/v1"

    mode = str(cfg.get("mode") or "chat").strip().lower()
    if mode not in ("chat", "workflow"):
        mode = "chat"
    default_timeout = (
        DEFAULT_WORKFLOW_TIMEOUT if mode == "workflow" else DEFAULT_CHAT_TIMEOUT
    )
    timeout = float(
        cfg.get("timeoutSeconds") or cfg.get("timeout_seconds") or default_timeout
    )
    user = str(cfg.get("user") or f"cockpit-{agent_code}").strip()
    return api_base, api_key, mode, timeout, user


def _convention_envelope(request: SpecialistInvokeRequest) -> dict[str, Any]:
    """Workflow 约定信封：把问题填进常见开始变量名。"""
    question = request.question or ""
    product_id = "" if request.product_id is None else str(request.product_id)
    agent_code = request.agent_code or ""
    question_aliases = (
        "query",
        "question",
        "input",
        "text",
        "content",
        "prompt",
        "message",
        "user_input",
        "user_query",
    )
    envelope: dict[str, Any] = {name: question for name in question_aliases}
    envelope["product_id"] = product_id
    envelope["productId"] = product_id
    envelope["agent_code"] = agent_code
    envelope["agentCode"] = agent_code
    return envelope


def _host_of(api_base: str) -> str:
    try:
        parsed = urlparse(api_base)
        return parsed.netloc or api_base[:80]
    except Exception:  # noqa: BLE001
        return api_base[:80]


def _timeout_hint(
    api_base: str,
    path: str,
    timeout: float,
    mode: str,
    exc: BaseException,
) -> str:
    host = _host_of(api_base)
    return (
        f"dify timeout after {int(timeout)}s · {host}{path} · mode={mode} · {exc}. "
        f"自托管请把 API Base 改成你的域名/v1；"
        f"国内访问 api.dify.ai 易超时；"
        f"Chat 应用请选 Chat 模式（勿用 Workflow）"
    )


async def _post_json(
    url: str,
    api_key: str,
    payload: dict[str, Any],
    timeout: float,
    *,
    mode: str,
) -> dict[str, Any]:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
            response = await client.post(url, headers=headers, json=payload)
            if response.status_code >= 400:
                raise ExternalProviderDisabledError(
                    f"dify http {response.status_code}: {response.text[:300]}"
                )
            data = response.json()
            if not isinstance(data, dict):
                raise ExternalProviderDisabledError("dify response is not an object")
            return data
    except httpx.TimeoutException as exc:
        parsed = urlparse(url)
        path = parsed.path or ""
        raise ExternalProviderDisabledError(
            _timeout_hint(f"{parsed.scheme}://{parsed.netloc}", path, timeout, mode, exc)
        ) from exc
    except httpx.HTTPError as exc:
        raise ExternalProviderDisabledError(f"dify http error: {exc}") from exc


def _parameter_keys(data: dict[str, Any]) -> list[str]:
    form = data.get("user_input_form") or data.get("userInputForm") or []
    keys: list[str] = []
    if isinstance(form, list):
        for item in form:
            if not isinstance(item, dict):
                continue
            for _kind, spec in item.items():
                if isinstance(spec, dict) and spec.get("variable"):
                    keys.append(str(spec["variable"]))
    return keys[:20]


def _extract_content(data: dict[str, Any]) -> str:
    answer = data.get("answer")
    if isinstance(answer, str) and answer.strip():
        return answer.strip()
    outputs = data.get("data", {}).get("outputs") if isinstance(data.get("data"), dict) else None
    if isinstance(outputs, dict):
        for key in ("text", "answer", "result", "output"):
            value = outputs.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
        for value in outputs.values():
            if isinstance(value, str) and value.strip():
                return value.strip()
    text = data.get("text")
    if isinstance(text, str) and text.strip():
        return text.strip()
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
