from typing import Any

from app.llm.client import LlmClient
from app.tools.registry import assert_tool_allowed, list_allowed_tools


class Orchestrator:
    """MVP：固定场景路由骨架；禁止多 Agent 自由协作。"""

    SCENE_ROUTES: dict[str, list[str]] = {
        "analyze_sales": ["get_sales", "get_orders", "get_traffic", "get_product"],
        "analyze_product": ["get_product", "get_sales", "get_traffic", "analyze_product"],
        "daily_report": ["get_sales", "get_orders", "get_traffic"],
        "optimize_product": ["get_product", "analyze_product", "generate_title"],
        "analyze_competitor": ["get_product", "analyze_product"],
        "free_text": ["get_sales", "get_product"],
        "diagnose": ["get_product", "get_sales", "get_traffic", "analyze_product"],
        "content": ["get_product", "generate_title", "generate_description", "generate_video_script"],
    }

    def __init__(self, llm: LlmClient) -> None:
        self.llm = llm

    def plan_tools(self, scene_code: str) -> list[str]:
        tools = self.SCENE_ROUTES.get(scene_code, self.SCENE_ROUTES["free_text"])
        for name in tools:
            assert_tool_allowed(name)
        return tools

    async def run_scaffold(self, scene_code: str, payload: dict[str, Any]) -> dict[str, Any]:
        planned = self.plan_tools(scene_code)
        prompt = f"scene={scene_code}; payload_keys={sorted(payload.keys())}; tools={planned}"
        llm_result = await self.llm.complete(prompt, system="You are an ecommerce ops agent scaffold.")
        return {
            "sceneCode": scene_code,
            "plannedTools": planned,
            "allowedToolsCatalog": list_allowed_tools(),
            "llm": {
                "mode": llm_result.get("mode"),
                "model": llm_result.get("model"),
                "content": llm_result.get("content"),
            },
            "status": "scaffold",
            "message": "Orchestrator scaffold only; business agents will be implemented in later tasks.",
        }
