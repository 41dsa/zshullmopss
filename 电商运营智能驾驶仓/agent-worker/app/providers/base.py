"""外部工作流 Provider 基础类型（避免 Adapter 与 __init__ 循环依赖）。"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


class ExternalProviderDisabledError(RuntimeError):
    """总开关关闭、缺密钥或调用失败；由协作层按 on_error 处理。"""


class ExternalProviderNotImplementedError(ExternalProviderDisabledError):
    """尚未接入真平台的 stub。"""


@dataclass
class SpecialistInvokeRequest:
    agent_code: str
    label: str
    question: str
    provider: str
    provider_config: dict[str, Any] = field(default_factory=dict)
    credential_ref: str | None = None
    product_id: int | None = None
    context_summary: dict[str, Any] | None = None


@dataclass
class SpecialistInvokeResult:
    content: str
    priority_action: str | None = None
    suggestions: list[str] = field(default_factory=list)
    evidence: list[dict[str, Any]] = field(default_factory=list)
    provider_meta: dict[str, Any] = field(default_factory=dict)


class ExternalWorkflowProvider(Protocol):
    name: str

    async def invoke(self, request: SpecialistInvokeRequest) -> SpecialistInvokeResult:
        """调用外部工作流。"""
