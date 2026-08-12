"""Coze / 扣子 Workflow Adapter。

区域：
- 国内默认 api_base=https://api.coze.cn
- 国际可配 https://api.coze.com
鉴权：PAT（Bearer）
执行：POST /v1/workflow/run（非流式），必填 workflow_id
"""

from __future__ import annotations

import json
import time
from typing import Any
from urllib.parse import urlparse

import httpx

from app.providers.base import (
    ExternalProviderDisabledError,
    SpecialistInvokeRequest,
    SpecialistInvokeResult,
)

_DEFAULT_CN_BASE = "https://api.coze.cn"
WORKFLOW_RUN_PATH = "/v1/workflow/run"
DEFAULT_TIMEOUT = 90.0
PROBE_LIGHT_TIMEOUT = 15.0


class CozeProvider:
    name = "coze"

    async def invoke(self, request: SpecialistInvokeRequest) -> SpecialistInvokeResult:
        cfg = request.provider_config or {}
        api_base, api_key, workflow_id, timeout = _resolve_connection(cfg)
        # 部分含库/变量节点的工作流可选关联 bot_id
        bot_id = str(cfg.get("botId") or cfg.get("bot_id") or "").strip() or None
        parameters = _convention_parameters(request, cfg)

        started = time.perf_counter()
        data = await self._run_workflow(
            api_base=api_base,
            api_key=api_key,
            workflow_id=workflow_id,
            parameters=parameters,
            bot_id=bot_id,
            timeout=timeout,
        )
        content = _extract_workflow_content(data)
        latency_ms = int((time.perf_counter() - started) * 1000)
        suggestions = _extract_suggestions(content)
        execute_id = str(
            data.get("execute_id") or data.get("executeId") or ""
        ).strip()
        return SpecialistInvokeResult(
            content=content or f"[Coze] empty response for {request.agent_code}",
            priority_action=suggestions[0] if suggestions else None,
            suggestions=suggestions,
            evidence=[],
            provider_meta={
                "provider": "coze",
                "mode": "workflow_run",
                "latencyMs": latency_ms,
                "path": WORKFLOW_RUN_PATH,
                "workflowId": workflow_id,
                "apiHost": _host_of(api_base),
                "externalRunId": execute_id,
                "debugUrl": str(data.get("debug_url") or data.get("debugUrl") or "")[:300]
                or None,
            },
        )

    async def probe_light(self, provider_config: dict[str, Any] | None) -> dict[str, Any]:
        """轻量连通：带短超时跑一次 workflow/run（ping），校验 PAT + workflowId。"""
        cfg = dict(provider_config or {})
        if "timeoutSeconds" not in cfg and "timeout_seconds" not in cfg:
            cfg["timeoutSeconds"] = PROBE_LIGHT_TIMEOUT
        result = await self.invoke(
            SpecialistInvokeRequest(
                agent_code="probe",
                label="probe",
                question="ping",
                provider="coze",
                provider_config=cfg,
            )
        )
        meta = dict(result.provider_meta or {})
        return {
            "ok": True,
            "latencyMs": meta.get("latencyMs"),
            "message": (result.content or "ok")[:240],
            "mode": "workflow_run",
            "path": WORKFLOW_RUN_PATH,
            "apiHost": meta.get("apiHost"),
            "workflowId": meta.get("workflowId"),
        }

    async def _run_workflow(
        self,
        *,
        api_base: str,
        api_key: str,
        workflow_id: str,
        parameters: dict[str, Any],
        bot_id: str | None,
        timeout: float,
    ) -> dict[str, Any]:
        url = f"{api_base.rstrip('/')}{WORKFLOW_RUN_PATH}"
        payload: dict[str, Any] = {
            "workflow_id": workflow_id,
            "parameters": parameters,
        }
        if bot_id:
            payload["bot_id"] = bot_id
        return await _request_json("POST", url, api_key, timeout, json_body=payload)


def _resolve_connection(cfg: dict[str, Any]) -> tuple[str, str, str, float]:
    api_base = str(
        cfg.get("apiBase") or cfg.get("api_base") or cfg.get("baseUrl") or ""
    ).strip()
    api_key = str(cfg.get("apiKey") or cfg.get("api_key") or cfg.get("token") or "").strip()
    workflow_id = str(
        cfg.get("workflowId")
        or cfg.get("workflow_id")
        # 兼容旧配置：曾误用 botId 存放工作流 ID
        or cfg.get("botId")
        or cfg.get("bot_id")
        or ""
    ).strip()
    if not api_key:
        raise ExternalProviderDisabledError(
            "coze api key missing; configure external_workflow.coze.api_key "
            "or agent providerConfig.apiKey"
        )
    if not workflow_id:
        raise ExternalProviderDisabledError(
            "coze workflowId missing; set agent providerConfig.workflowId "
            "(从工作流 URL 的 workflow_id 参数获取)"
        )
    if not api_base:
        api_base = _DEFAULT_CN_BASE
    timeout = float(cfg.get("timeoutSeconds") or cfg.get("timeout_seconds") or DEFAULT_TIMEOUT)
    return api_base, api_key, workflow_id, timeout


def _convention_parameters(
    request: SpecialistInvokeRequest,
    cfg: dict[str, Any],
) -> dict[str, Any]:
    """开始节点约定：把用户问题写入常见入参名。"""
    question = request.question or ""
    # 若配置了单一 inputKey，只填该键，避免多余字段干扰
    input_key = str(cfg.get("inputKey") or cfg.get("input_key") or "").strip()
    if input_key:
        return {input_key: question}
    aliases = (
        "input",
        "query",
        "question",
        "text",
        "content",
        "USER_INPUT",
        "user_input",
        "prompt",
    )
    return {name: question for name in aliases}


def _host_of(api_base: str) -> str:
    try:
        parsed = urlparse(api_base)
        return parsed.netloc or api_base[:80]
    except Exception:  # noqa: BLE001
        return api_base[:80]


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
        raise ExternalProviderDisabledError(
            f"coze timeout after {int(timeout)}s · {_host_of(url)} · {exc}"
        ) from exc
    except httpx.HTTPError as exc:
        raise ExternalProviderDisabledError(f"coze http error: {exc}") from exc


def _extract_workflow_content(payload: dict[str, Any]) -> str:
    """解析 /v1/workflow/run 的 data（常为 JSON 字符串，内含 output）。"""
    raw = payload.get("data")
    parsed: Any = raw
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return ""
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError:
            return text
    if isinstance(parsed, dict):
        for key in ("output", "text", "answer", "result", "content", "data"):
            value = parsed.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
            if isinstance(value, (dict, list)):
                try:
                    return json.dumps(value, ensure_ascii=False)
                except Exception:  # noqa: BLE001
                    return str(value)
        # 单值字典
        if len(parsed) == 1:
            only = next(iter(parsed.values()))
            if isinstance(only, str) and only.strip():
                return only.strip()
        try:
            return json.dumps(parsed, ensure_ascii=False)
        except Exception:  # noqa: BLE001
            return str(parsed)
    if isinstance(parsed, list):
        try:
            return json.dumps(parsed, ensure_ascii=False)
        except Exception:  # noqa: BLE001
            return str(parsed)
    if isinstance(parsed, str):
        return parsed.strip()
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


# 兼容旧单测导入名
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
    for item in reversed(messages):
        content = item.get("content")
        if isinstance(content, str) and content.strip():
            return content.strip()
    return ""
