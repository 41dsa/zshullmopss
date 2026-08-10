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
