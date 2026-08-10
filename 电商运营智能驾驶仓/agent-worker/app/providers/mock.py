"""Mock 外部 Provider：零出站，供 CI / EXTERNAL_WORKFLOW_USE_MOCK。"""

from __future__ import annotations

import time

from app.providers.base import SpecialistInvokeRequest, SpecialistInvokeResult


class MockExternalProvider:
    """确定性回复，不发起任何 HTTP。"""

    def __init__(self, name: str = "mock") -> None:
        self.name = name

    async def invoke(self, request: SpecialistInvokeRequest) -> SpecialistInvokeResult:
        started = time.perf_counter()
        label = request.label or request.agent_code
        content = (
            f"[mock:{self.name}] {label} 已响应（无出站）。"
            f"问题摘要：{(request.question or '')[:80]}"
        )
        latency_ms = max(1, int((time.perf_counter() - started) * 1000))
        return SpecialistInvokeResult(
            content=content,
            priority_action="确认本地/外部开关与密钥配置",
            suggestions=["确认本地/外部开关与密钥配置", "上架后再发起多 Agent 协作"],
            evidence=[],
            provider_meta={
                "provider": self.name,
                "mode": "mock",
                "latencyMs": latency_ms,
                "mock": True,
                "externalRunId": f"mock-{request.agent_code}",
            },
        )
