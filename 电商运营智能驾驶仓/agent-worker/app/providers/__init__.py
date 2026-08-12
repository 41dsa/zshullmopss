"""外部工作流 Provider 契约与注册表（T4-01）。"""

from __future__ import annotations

import os
from typing import Any

from app.providers.base import (
    ExternalProviderDisabledError,
    ExternalProviderNotImplementedError,
    ExternalWorkflowProvider,
    SpecialistInvokeRequest,
    SpecialistInvokeResult,
)
from app.providers.coze import CozeProvider
from app.providers.dify import DifyProvider
from app.providers.mock import MockExternalProvider


class StubExternalProvider:
    """占位实现：显式失败且零出站。"""

    def __init__(self, name: str) -> None:
        self.name = name

    async def invoke(self, request: SpecialistInvokeRequest) -> SpecialistInvokeResult:
        raise ExternalProviderNotImplementedError(
            f"provider={self.name} not implemented; "
            f"agent={request.agent_code} (no outbound HTTP)"
        )


_PROVIDERS: dict[str, ExternalWorkflowProvider] = {
    "coze": CozeProvider(),
    "dify": DifyProvider(),
    "mock": MockExternalProvider("mock"),
}


def use_mock_providers() -> bool:
    raw = (os.getenv("EXTERNAL_WORKFLOW_USE_MOCK") or "").strip().lower()
    return raw in ("1", "true", "yes", "on")


def get_external_provider(provider: str) -> ExternalWorkflowProvider | None:
    code = (provider or "local").strip().lower()
    if code in ("", "local"):
        return None
    if use_mock_providers() and code in ("coze", "dify", "mock"):
        return MockExternalProvider(code if code != "mock" else "mock")
    return _PROVIDERS.get(code)


def is_provider_enabled(
    provider: str,
    policy: dict[str, Any] | None,
) -> bool:
    code = (provider or "local").strip().lower()
    if code in ("", "local", "mock"):
        return True
    if not isinstance(policy, dict):
        return False
    if code == "coze":
        return bool(policy.get("cozeEnabled") or policy.get("coze_enabled"))
    if code == "dify":
        return bool(policy.get("difyEnabled") or policy.get("dify_enabled"))
    return False


def on_error_strategy(policy: dict[str, Any] | None) -> str:
    if not isinstance(policy, dict):
        return "skip"
    raw = str(policy.get("onError") or policy.get("on_error") or "skip").strip().lower()
    if raw in ("skip", "fallback_local", "fail_run"):
        return raw
    return "skip"


def merge_provider_credentials(
    provider: str,
    provider_config: dict[str, Any] | None,
    policy: dict[str, Any] | None,
) -> dict[str, Any]:
    """将全局密钥合并进专家配置（专家级优先）。"""
    cfg = dict(provider_config or {})
    if not isinstance(policy, dict):
        return cfg
    code = (provider or "").strip().lower()
    if code == "dify":
        if not cfg.get("apiKey") and not cfg.get("api_key"):
            key = policy.get("difyApiKey") or policy.get("dify_api_key")
            if key:
                cfg["apiKey"] = str(key)
        if not cfg.get("apiBase") and not cfg.get("api_base"):
            base = policy.get("difyApiBase") or policy.get("dify_api_base")
            if base:
                cfg["apiBase"] = str(base)
    if code == "coze":
        if not cfg.get("apiKey") and not cfg.get("api_key") and not cfg.get("token"):
            key = policy.get("cozeApiKey") or policy.get("coze_api_key")
            if key:
                cfg["apiKey"] = str(key)
        if not cfg.get("apiBase") and not cfg.get("api_base"):
            base = policy.get("cozeApiBase") or policy.get("coze_api_base")
            if base:
                cfg["apiBase"] = str(base)
    return cfg


async def probe_external_provider(
    *,
    provider: str,
    agent_code: str,
    label: str,
    provider_config: dict[str, Any] | None,
    force_mock: bool = False,
) -> dict[str, Any]:
    """探测连通。Dify 优先轻量 GET /parameters，避免 Workflow 全量跑超时。"""
    code = (provider or "").strip().lower()
    cfg = dict(provider_config or {})
    if "timeoutSeconds" not in cfg and "timeout_seconds" not in cfg:
        # 非轻量回退路径仍用较短超时；Dify light probe 自带 12s
        cfg["timeoutSeconds"] = 25
    if "pollIntervalSeconds" not in cfg:
        cfg["pollIntervalSeconds"] = 0.5

    if force_mock or use_mock_providers() or code == "mock":
        adapter: ExternalWorkflowProvider = MockExternalProvider(
            code if code in ("coze", "dify") else "mock"
        )
        result = await adapter.invoke(
            SpecialistInvokeRequest(
                agent_code=agent_code,
                label=label,
                question="ping：请仅回复 ok",
                provider=code or "mock",
                provider_config=cfg,
            )
        )
        meta = dict(result.provider_meta or {})
        target = _describe_target(code, cfg)
        return {
            "ok": True,
            "provider": code,
            "agentCode": agent_code,
            "latencyMs": meta.get("latencyMs"),
            "message": (result.content or "")[:240],
            "target": target,
            "providerMeta": {
                "mode": meta.get("mode") or target.get("mode"),
                "mock": True,
                "externalRunId": meta.get("externalRunId"),
                "probe": "mock",
            },
        }

    adapter_or_none = get_external_provider(code)
    if adapter_or_none is None:
        raise ExternalProviderDisabledError(f"unknown provider: {code}")

    # Dify / Coze：优先轻量探测
    if code in ("dify", "coze") and hasattr(adapter_or_none, "probe_light"):
        light = await adapter_or_none.probe_light(cfg)  # type: ignore[attr-defined]
        target = _describe_target(code, cfg)
        form_keys = light.get("userInputFormKeys") or []
        if form_keys:
            target = {
                **target,
                "summary": f"{target.get('summary') or ''} · 开始变量={','.join(form_keys)}".strip(
                    " ·"
                ),
            }
        wf = light.get("workflowId")
        if wf:
            target = {
                **target,
                "summary": (
                    f"workflowId={wf}"
                    if not target.get("summary")
                    else str(target.get("summary"))
                ),
            }
        return {
            "ok": True,
            "provider": code,
            "agentCode": agent_code,
            "latencyMs": light.get("latencyMs"),
            "message": str(light.get("message") or "ok")[:240],
            "target": target,
            "providerMeta": {
                "mode": light.get("mode") or target.get("mode"),
                "mock": False,
                "probe": "light",
                "path": light.get("path"),
                "apiHost": light.get("apiHost"),
                "workflowId": light.get("workflowId"),
            },
        }

    result = await adapter_or_none.invoke(
        SpecialistInvokeRequest(
            agent_code=agent_code,
            label=label,
            question="ping：请仅回复 ok",
            provider=code or "mock",
            provider_config=cfg,
        )
    )
    meta = dict(result.provider_meta or {})
    target = _describe_target(code, cfg)
    return {
        "ok": True,
        "provider": code,
        "agentCode": agent_code,
        "latencyMs": meta.get("latencyMs"),
        "message": (result.content or "")[:240],
        "target": target,
        "providerMeta": {
            "mode": meta.get("mode") or target.get("mode"),
            "mock": bool(meta.get("mock")),
            "externalRunId": meta.get("externalRunId"),
            "probe": "invoke",
        },
    }


def _describe_target(provider: str, cfg: dict[str, Any]) -> dict[str, Any]:
    mode = str(cfg.get("mode") or "").strip().lower() or None
    bot_id = str(cfg.get("botId") or cfg.get("bot_id") or "").strip() or None
    workflow_id = str(
        cfg.get("workflowId") or cfg.get("workflow_id") or ""
    ).strip() or None
    # 兼容：旧配置把工作流 ID 写在 botId
    if not workflow_id and provider == "coze" and bot_id:
        workflow_id = bot_id
    parts: list[str] = []
    run_path: str | None = None
    if provider == "coze":
        parts.append(
            f"workflowId={workflow_id}" if workflow_id else "workflowId=未配置"
        )
        run_path = "/v1/workflow/run"
        parts.append(f"path={run_path}")
        if bot_id and bot_id != workflow_id:
            parts.append(f"botId(可选)={bot_id}")
    elif provider == "dify":
        mode_eff = mode or "chat"
        parts.append(f"mode={mode_eff}")
        if mode_eff == "workflow":
            run_path = "/workflows/run"
            parts.append("约定信封自动填 query/question/input 等")
            parts.append(f"path={run_path}")
        else:
            parts.append("目标=App API Key 绑定的 Chat 应用 · query=协作问题")
    else:
        parts.append(provider or "unknown")
    return {
        "mode": mode or ("workflow_run" if provider == "coze" else ("chat" if provider == "dify" else None)),
        "botId": bot_id,
        "workflowId": workflow_id,
        "runPath": run_path,
        "summary": " · ".join(parts),
    }


__all__ = [
    "ExternalProviderDisabledError",
    "ExternalProviderNotImplementedError",
    "ExternalWorkflowProvider",
    "SpecialistInvokeRequest",
    "SpecialistInvokeResult",
    "StubExternalProvider",
    "get_external_provider",
    "is_provider_enabled",
    "merge_provider_credentials",
    "on_error_strategy",
    "probe_external_provider",
    "use_mock_providers",
]
