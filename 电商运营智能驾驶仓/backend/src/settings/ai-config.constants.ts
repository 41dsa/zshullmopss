/** 可管理的 AI 配置键与默认值（单租户 KV） */
export const AI_CONFIG_DEFS: ReadonlyArray<{
  key: string;
  defaultValue: string;
  description: string;
  secret?: boolean;
}> = [
  {
    key: 'llm.mode',
    defaultValue: 'http',
    description: '调用模式：mock | http（无 Key 时 Worker 仍回退 mock）',
  },
  {
    key: 'llm.model',
    defaultValue: 'deepseek-chat',
    description: '默认模型标识',
  },
  {
    key: 'llm.temperature',
    defaultValue: '0.3',
    description: '生成温度（0–2）',
  },
  {
    key: 'llm.base_url',
    defaultValue: '',
    description: 'OpenAI 兼容接口 Base URL',
  },
  {
    key: 'llm.api_key',
    defaultValue: '',
    description: 'API Key（加密存储，接口不回传明文）',
    secret: true,
  },
  {
    key: 'llm.timeout_seconds',
    defaultValue: '30',
    description: 'LLM 请求超时秒数',
  },
  {
    key: 'platform_write.enabled',
    defaultValue: '0',
    description: '平台写入总开关：0 关闭（默认）| 1 开启；仅 Mock 本地镜像',
  },
  {
    key: 'platform_write.allow_actions',
    defaultValue: 'title',
    description: '允许的写入动作（逗号分隔）：title,main_image,detail,price',
  },
  {
    key: 'platform_write.allow_connection_ids',
    defaultValue: '*',
    description: '允许写入的连接 ID（逗号分隔）；* 表示全部已启用连接',
  },
  {
    key: 'platform_write.price_floor_cent',
    defaultValue: '100',
    description: '调价下限（分）；空或 0 表示不限制',
  },
  {
    key: 'platform_write.price_ceiling_cent',
    defaultValue: '',
    description: '调价上限（分）；空或 0 表示不限制',
  },
  {
    key: 'ad_write.enabled',
    defaultValue: '0',
    description: '广告写入总开关：0 关闭（默认）| 1 开启；仅 Mock 本地投放镜像',
  },
  {
    key: 'ad_write.allow_actions',
    defaultValue: 'create_plan,adjust_budget',
    description: '允许的广告写入动作（逗号分隔）：create_plan,adjust_budget',
  },
  {
    key: 'ad_write.allow_connection_ids',
    defaultValue: '*',
    description: '允许广告写入的连接 ID（逗号分隔）；* 表示全部',
  },
  {
    key: 'ad_write.max_daily_budget_cent',
    defaultValue: '500000',
    description: '单计划日预算上限（分）；空或 0 表示不限制',
  },
  {
    key: 'ad_write.min_target_roas',
    defaultValue: '2',
    description: '目标 ROAS 下限；空或 0 表示不限制',
  },
  {
    key: 'auto_exec.mode',
    defaultValue: 'suggest_only',
    description: '自动执行模式：suggest_only|semi|auto（默认仅建议）',
  },
  {
    key: 'auto_exec.allow_actions',
    defaultValue: 'product_title',
    description:
      '允许闭环的动作（逗号分隔）：product_title,product_price,ad_create_plan',
  },
  {
    key: 'auto_exec.allow_connection_ids',
    defaultValue: '*',
    description: '允许自动执行的连接 ID（逗号分隔）；* 表示全部',
  },
  {
    key: 'agent_collab.enabled',
    defaultValue: '1',
    description: '多 Agent 自由协作开关：0 关闭 | 1 开启（默认开，仅读 Tool）',
  },
  {
    key: 'agent_collab.max_rounds',
    defaultValue: '4',
    description: '协作最大轮次（含 planner/resolver；建议 3–6）',
  },
  {
    key: 'external_workflow.coze.enabled',
    defaultValue: '0',
    description: 'Coze 外部工作流总开关：0 关闭（默认）| 1 开启',
  },
  {
    key: 'external_workflow.dify.enabled',
    defaultValue: '0',
    description: 'Dify 外部工作流总开关：0 关闭（默认）| 1 开启',
  },
  {
    key: 'external_workflow.on_error',
    defaultValue: 'skip',
    description: '外部专家失败策略：skip | fallback_local | fail_run（默认 skip）',
  },
  {
    key: 'external_workflow.dify.api_base',
    defaultValue: 'https://api.dify.ai/v1',
    description: 'Dify Service API Base URL（云或自托管）',
  },
  {
    key: 'external_workflow.dify.api_key',
    defaultValue: '',
    description: 'Dify 应用 API Key（加密存储；也可在专家 providerConfig 覆盖）',
    secret: true,
  },
  {
    key: 'external_workflow.coze.api_base',
    defaultValue: 'https://api.coze.cn',
    description:
      'Coze/扣子 API Base：国内 https://api.coze.cn；国际 https://api.coze.com',
  },
  {
    key: 'external_workflow.coze.api_key',
    defaultValue: '',
    description: 'Coze 个人访问令牌 PAT（加密存储；也可在专家 providerConfig 覆盖）',
    secret: true,
  },
];

export const AI_CONFIG_SECRET_KEYS = new Set(
  AI_CONFIG_DEFS.filter((item) => item.secret).map((item) => item.key),
);

export const AI_CONFIG_ALLOWED_KEYS = new Set(AI_CONFIG_DEFS.map((item) => item.key));
