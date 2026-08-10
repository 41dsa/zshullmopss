from fastapi import Depends, FastAPI
from pydantic import BaseModel, Field

from app.agents.assistant_chat import run_assistant_chat
from app.agents.collaborate import run_collaboration
from app.agents.content_generate import generate_content
from app.agents.product_diagnose import diagnose_product
from app.agents.product_optimize import optimize_from_diagnosis
from app.config import get_settings
from app.llm.client import LlmClient
from app.llm.runtime_settings import settings_with_ai_config
from app.orchestrator import Orchestrator
from app.security import require_internal_token
from app.tools.registry import list_allowed_tools

app = FastAPI(
    title="Ecommerce Ops Cockpit Agent Worker",
    version="1.0.0",
    description="Internal AI orchestration worker (no platform write tools in MVP)",
)


class ScaffoldRequest(BaseModel):
    scene_code: str = Field(default="free_text", alias="sceneCode")
    payload: dict = Field(default_factory=dict)

    model_config = {"populate_by_name": True}


def get_orchestrator() -> Orchestrator:
    return Orchestrator(LlmClient(get_settings()))


@app.get("/health")
async def health() -> dict:
    settings = await settings_with_ai_config(get_settings())
    return {
        "status": "ok",
        "llmMode": settings.llm_mode,
        "llmModel": settings.llm_model,
        "service": "agent-worker",
    }


@app.get("/v1/tools", dependencies=[Depends(require_internal_token)])
async def tools() -> dict:
    return {"tools": list_allowed_tools()}


@app.post("/v1/diagnose", dependencies=[Depends(require_internal_token)])
async def diagnose(body: ScaffoldRequest) -> dict:
    """真实诊断：拉商品数据 + LLM（mock/http）结构化落库前结果。"""
    settings = await settings_with_ai_config(get_settings())
    payload = body.payload or {}
    product_id = payload.get("productId") or payload.get("product_id")
    if product_id is None:
        return {
            "status": "error",
            "message": "productId required",
            "sceneCode": "diagnose",
        }
    try:
        return await diagnose_product(settings, LlmClient(settings), int(product_id))
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "error",
            "message": str(exc),
            "sceneCode": "diagnose",
            "productId": int(product_id),
        }


@app.post("/v1/optimize", dependencies=[Depends(require_internal_token)])
async def optimize(body: ScaffoldRequest) -> dict:
    """基于诊断结构化生成优化方案。"""
    settings = await settings_with_ai_config(get_settings())
    payload = body.payload or {}
    try:
        return await optimize_from_diagnosis(settings, LlmClient(settings), payload)
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "error",
            "message": str(exc),
            "sceneCode": "optimize",
            "productId": payload.get("productId") or payload.get("product_id"),
        }


@app.post("/v1/assistant", dependencies=[Depends(require_internal_token)])
async def assistant(body: ScaffoldRequest, orchestrator: Orchestrator = Depends(get_orchestrator)) -> dict:
    settings = await settings_with_ai_config(get_settings())
    try:
        return await run_assistant_chat(
            settings,
            LlmClient(settings),
            orchestrator,
            body.scene_code,
            body.payload or {},
        )
    except ValueError as exc:
        return {
            "status": "error",
            "message": str(exc),
            "sceneCode": body.scene_code,
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "error",
            "message": str(exc),
            "sceneCode": body.scene_code,
        }


@app.post("/v1/collaborate", dependencies=[Depends(require_internal_token)])
async def collaborate(
    body: ScaffoldRequest,
    orchestrator: Orchestrator = Depends(get_orchestrator),
) -> dict:
    """T3-05：多 Agent 自由协作（动态规划 + 消息 + 冲突消解）；无写 Tool。"""
    settings = await settings_with_ai_config(get_settings())
    payload = body.payload or {}
    max_rounds = payload.get("maxRounds") or payload.get("max_rounds") or 4
    try:
        return await run_collaboration(
            settings,
            LlmClient(settings),
            orchestrator,
            payload,
            max_rounds=int(max_rounds),
        )
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "error",
            "message": str(exc),
            "mode": "collaborate",
        }


@app.post("/v1/external-chat", dependencies=[Depends(require_internal_token)])
async def external_chat(body: ScaffoldRequest) -> dict:
    """T4-01 波次 E：外部专家场景直聊（不经多 Agent 协作）。"""
    from app.providers import (
        ExternalProviderDisabledError,
        SpecialistInvokeRequest,
        get_external_provider,
    )

    payload = body.payload or {}
    provider = str(payload.get("provider") or "").strip().lower()
    agent_code = str(payload.get("agentCode") or payload.get("agent_code") or "").strip()
    label = str(payload.get("label") or agent_code).strip()
    question = str(payload.get("question") or "").strip()
    raw_cfg = payload.get("providerConfig") or payload.get("provider_config") or {}
    if not isinstance(raw_cfg, dict):
        raw_cfg = {}
    if not provider or provider == "local":
        return {"status": "error", "message": "external-chat requires provider coze|dify"}
    if not agent_code:
        return {"status": "error", "message": "agentCode required"}
    if not question:
        return {"status": "error", "message": "question required"}

    adapter = get_external_provider(provider)
    if adapter is None:
        return {"status": "error", "message": f"unknown provider: {provider}"}
    try:
        result = await adapter.invoke(
            SpecialistInvokeRequest(
                agent_code=agent_code,
                label=label or agent_code,
                question=question,
                provider=provider,
                provider_config=dict(raw_cfg),
                credential_ref=(
                    str(payload["credentialRef"])
                    if payload.get("credentialRef") is not None
                    else (
                        str(payload["credential_ref"])
                        if payload.get("credential_ref") is not None
                        else None
                    )
                ),
                product_id=None,
            )
        )
        return {
            "status": "ok",
            "content": result.content,
            "structuredResult": None,
            "providerMeta": {
                **(result.provider_meta or {}),
                "provider": provider,
                "agentCode": agent_code,
            },
            "sceneCode": body.scene_code,
        }
    except ExternalProviderDisabledError as exc:
        return {"status": "error", "message": str(exc)[:300], "sceneCode": body.scene_code}
    except Exception as exc:  # noqa: BLE001
        return {"status": "error", "message": str(exc)[:300], "sceneCode": body.scene_code}


@app.post("/v1/provider-probe", dependencies=[Depends(require_internal_token)])
async def provider_probe(body: ScaffoldRequest) -> dict:
    """T4-01 波次 D：外部 Provider 探测连通（可 forceMock 零出站）。"""
    from app.providers import (
        ExternalProviderDisabledError,
        merge_provider_credentials,
        probe_external_provider,
    )

    payload = body.payload or {}
    provider = str(payload.get("provider") or "").strip().lower()
    agent_code = str(payload.get("agentCode") or payload.get("agent_code") or "probe").strip()
    label = str(payload.get("label") or agent_code).strip()
    force_mock = bool(payload.get("forceMock") or payload.get("force_mock"))
    external_policy = payload.get("externalWorkflow") or payload.get("external_workflow") or {}
    raw_cfg = payload.get("providerConfig") or payload.get("provider_config") or {}
    if not isinstance(raw_cfg, dict):
        raw_cfg = {}
    merged = merge_provider_credentials(provider, raw_cfg, external_policy if isinstance(external_policy, dict) else {})
    try:
        result = await probe_external_provider(
            provider=provider,
            agent_code=agent_code,
            label=label,
            provider_config=merged,
            force_mock=force_mock,
        )
        return {"status": "ok", **result}
    except ExternalProviderDisabledError as exc:
        return {
            "status": "error",
            "ok": False,
            "provider": provider,
            "agentCode": agent_code,
            "message": str(exc)[:300],
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "error",
            "ok": False,
            "provider": provider,
            "agentCode": agent_code,
            "message": str(exc)[:300],
        }


@app.post("/v1/content", dependencies=[Depends(require_internal_token)])
async def content(body: ScaffoldRequest) -> dict:
    """内容生成：MVP 支持 title 多候选；不发布到平台。"""
    settings = await settings_with_ai_config(get_settings())
    try:
        return await generate_content(settings, LlmClient(settings), body.payload or {})
    except Exception as exc:  # noqa: BLE001
        payload = body.payload or {}
        return {
            "status": "error",
            "message": str(exc),
            "sceneCode": "content",
            "productId": payload.get("productId") or payload.get("product_id"),
        }
