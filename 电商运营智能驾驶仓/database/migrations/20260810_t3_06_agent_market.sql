-- T3-06 Agent 市场：目录与日用量
CREATE TABLE IF NOT EXISTS agent_catalog (
  id              bigserial PRIMARY KEY,
  agent_code      varchar(64)  NOT NULL UNIQUE,
  name            varchar(128) NOT NULL,
  description     text,
  tools_json      jsonb        NOT NULL DEFAULT '[]'::jsonb,
  keywords_json   jsonb        NOT NULL DEFAULT '[]'::jsonb,
  enabled         boolean      NOT NULL DEFAULT true,
  quota_daily     int          NOT NULL DEFAULT 100,
  sort_order      int          NOT NULL DEFAULT 100,
  created_at      timestamptz  NOT NULL DEFAULT now(),
  updated_at      timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agent_catalog_enabled ON agent_catalog (enabled, sort_order);

CREATE TABLE IF NOT EXISTS agent_usage_daily (
  id              bigserial PRIMARY KEY,
  agent_code      varchar(64)  NOT NULL REFERENCES agent_catalog (agent_code),
  usage_date      date         NOT NULL,
  call_count      int          NOT NULL DEFAULT 0,
  updated_at      timestamptz  NOT NULL DEFAULT now(),
  UNIQUE (agent_code, usage_date)
);

INSERT INTO agent_catalog (agent_code, name, description, tools_json, keywords_json, enabled, quota_daily, sort_order)
VALUES
  (
    'sales_analyst',
    '销售分析 Agent',
    '分析销售、订单与流量波动',
    '["get_sales","get_orders","get_traffic"]'::jsonb,
    '["销售","gmv","成交","订单","日报","流量","转化"]'::jsonb,
    true,
    200,
    10
  ),
  (
    'product_analyst',
    '商品分析 Agent',
    '诊断商品表现与优化方向',
    '["get_product","get_sales","get_traffic"]'::jsonb,
    '["商品","sku","诊断","优化","竞品","转化","主图"]'::jsonb,
    true,
    200,
    20
  ),
  (
    'content_advisor',
    '内容建议 Agent',
    '标题/卖点等内容建议（不发布到平台）',
    '["get_product"]'::jsonb,
    '["标题","文案","内容","卖点","脚本","详情"]'::jsonb,
    true,
    200,
    30
  )
ON CONFLICT (agent_code) DO NOTHING;
