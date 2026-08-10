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
];

export const AI_CONFIG_SECRET_KEYS = new Set(
  AI_CONFIG_DEFS.filter((item) => item.secret).map((item) => item.key),
);

export const AI_CONFIG_ALLOWED_KEYS = new Set(AI_CONFIG_DEFS.map((item) => item.key));
