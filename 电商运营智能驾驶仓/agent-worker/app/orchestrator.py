from typing import Any

from app.config import Settings, get_settings
from app.llm.client import LlmClient
from app.tools.nest_client import fetch_product
from app.tools.registry import assert_tool_allowed, list_allowed_tools


# 助手 PRD 六场景（五快捷入口 + 自由提问）
ASSISTANT_SCENE_CODES: frozenset[str] = frozenset(
    {
        "analyze_sales",
        "analyze_product",
        "daily_report",
        "optimize_product",
        "analyze_competitor",
        "free_text",
    }
)


class Orchestrator:
    """场景固定路由 + 可插拔协作规划（T3-05）；平台写不在 Agent Tool 内。"""

    # 场景 → Tool 编排映射（助手五场景 + 内部 diagnose/content）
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

    def __init__(self, llm: LlmClient, settings: Settings | None = None) -> None:
        self.llm = llm
        self.settings = settings or get_settings()

    def plan_tools(self, scene_code: str) -> list[str]:
        tools = self.SCENE_ROUTES.get(scene_code, self.SCENE_ROUTES["free_text"])
        for name in tools:
            assert_tool_allowed(name)
        return tools

    def plan_collaboration_agents(
        self,
        question: str,
        allowed_agents: list[dict[str, Any]] | None = None,
    ) -> list[str]:
        """根据问题关键词动态选定专家 Agent；可被市场白名单过滤（T3-06）。"""
        from app.agents.collaborate import SPECIALIST_REGISTRY, build_registry_from_market

        registry = (
            build_registry_from_market(allowed_agents)
            if allowed_agents
            else SPECIALIST_REGISTRY
        )
        if not registry:
            return []

        text = (question or "").lower()
        scored: list[tuple[int, str]] = []
        for code, meta in registry.items():
            score = 0
            for kw in meta.get("keywords") or ():
                if str(kw).lower() in text:
                    score += 1
            if score > 0:
                scored.append((score, code))
        scored.sort(key=lambda item: (-item[0], item[1]))
        if scored:
            return [code for _, code in scored[:3]]
        # 默认取市场上可用的前两个
        codes = list(registry.keys())
        return codes[:2] if codes else []

    def assert_assistant_scene(self, scene_code: str) -> None:
        if scene_code not in ASSISTANT_SCENE_CODES:
            raise ValueError(
                "illegal sceneCode; allowed: "
                + ", ".join(sorted(ASSISTANT_SCENE_CODES))
            )

    async def run_scaffold(self, scene_code: str, payload: dict[str, Any]) -> dict[str, Any]:
        planned = self.plan_tools(scene_code)
        tool_results = await self._execute_available_tools(planned, payload)
        prompt = f"scene={scene_code}; payload_keys={sorted(payload.keys())}; tools={planned}"
        llm_result = await self.llm.complete(prompt, system="You are an ecommerce ops agent scaffold.")
        return {
            "sceneCode": scene_code,
            "plannedTools": planned,
            "routeMapped": scene_code in self.SCENE_ROUTES,
            "allowedToolsCatalog": list_allowed_tools(),
            "toolResults": tool_results,
            "llm": {
                "mode": llm_result.get("mode"),
                "model": llm_result.get("model"),
                "content": llm_result.get("content"),
            },
            "status": "scaffold",
            "message": "Orchestrator scaffold only; business agents will be implemented in later tasks.",
        }

    async def _execute_available_tools(
        self,
        planned: list[str],
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """当前仅落地 get_product；其余 Tool 后续任务接入。"""
        results: dict[str, Any] = {}
        if "get_product" not in planned:
            return results

        product_id = payload.get("productId") or payload.get("product_id")
        if product_id is None:
            results["get_product"] = {"status": "skipped", "reason": "productId missing"}
            return results

        try:
            product = await fetch_product(self.settings, int(product_id))
            results["get_product"] = {"status": "ok", "data": product}
        except Exception as exc:  # noqa: BLE001 — scaffold 需回传错误给调用方
            results["get_product"] = {
                "status": "error",
                "message": str(exc),
            }
        return results
