"""Tool 白名单：仅允许查询 / 分析 / 内容生成 / 任务类，禁止平台写操作。"""

from dataclasses import dataclass


@dataclass(frozen=True)
class ToolDefinition:
    name: str
    category: str
    description: str
    allows_platform_write: bool = False


ALLOWED_TOOLS: dict[str, ToolDefinition] = {
    "get_sales": ToolDefinition("get_sales", "data", "查询销售数据"),
    "get_orders": ToolDefinition("get_orders", "data", "查询订单数据"),
    "get_traffic": ToolDefinition("get_traffic", "data", "查询流量数据"),
    "get_product": ToolDefinition("get_product", "data", "查询商品数据"),
    "analyze_product": ToolDefinition("analyze_product", "product", "商品诊断分析"),
    "generate_title": ToolDefinition("generate_title", "content", "生成商品标题"),
    "generate_description": ToolDefinition("generate_description", "content", "生成卖点/详情文案"),
    "generate_video_script": ToolDefinition("generate_video_script", "content", "生成短视频脚本"),
    "create_task": ToolDefinition("create_task", "task", "创建任务"),
    "update_task": ToolDefinition("update_task", "task", "更新任务"),
    "approve_task": ToolDefinition("approve_task", "task", "审批任务"),
}

# 明确禁止的平台写操作（Phase 3 前不得注册）
FORBIDDEN_PLATFORM_WRITE_TOOLS = frozenset(
    {
        "update_product",
        "update_price",
        "create_ad_campaign",
        "publish_content",
    }
)


def assert_tool_allowed(tool_name: str) -> ToolDefinition:
    if tool_name in FORBIDDEN_PLATFORM_WRITE_TOOLS:
        raise PermissionError(f"platform write tool is forbidden in MVP: {tool_name}")
    tool = ALLOWED_TOOLS.get(tool_name)
    if tool is None:
        raise KeyError(f"unknown tool: {tool_name}")
    if tool.allows_platform_write:
        raise PermissionError(f"platform write tool is forbidden: {tool_name}")
    return tool


def list_allowed_tools() -> list[dict[str, str]]:
    return [
        {"name": t.name, "category": t.category, "description": t.description}
        for t in ALLOWED_TOOLS.values()
    ]
