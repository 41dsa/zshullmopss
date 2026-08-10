-- T3-03 广告受控写入（Mock 本地镜像；非真实广告平台）
CREATE TABLE IF NOT EXISTS ad_campaign (
  id                   bigserial PRIMARY KEY,
  connection_id        bigint       NOT NULL REFERENCES platform_connection (id),
  product_id           bigint REFERENCES product (id),
  name                 varchar(128) NOT NULL,
  status               varchar(32)  NOT NULL DEFAULT 'draft',
  daily_budget_cent    bigint       NOT NULL DEFAULT 0,
  target_roas          numeric(10, 2),
  mock_realized_roas   numeric(10, 2),
  external_ref         varchar(64),
  raw_json             jsonb,
  created_by           bigint REFERENCES sys_user (id),
  created_at           timestamptz  NOT NULL DEFAULT now(),
  updated_at           timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ad_campaign_connection ON ad_campaign (connection_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_campaign_product ON ad_campaign (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_campaign_status ON ad_campaign (status, created_at DESC);

CREATE TABLE IF NOT EXISTS ad_write_request (
  id                bigserial PRIMARY KEY,
  campaign_id       bigint REFERENCES ad_campaign (id),
  connection_id     bigint       NOT NULL REFERENCES platform_connection (id),
  product_id        bigint REFERENCES product (id),
  action_type       varchar(32)  NOT NULL,
  status            varchar(32)  NOT NULL DEFAULT 'preview',
  before_json       jsonb        NOT NULL,
  after_json        jsonb        NOT NULL,
  adapter_name      varchar(64)  NOT NULL DEFAULT 'mock_ad_write',
  applied_at        timestamptz,
  rolled_back_at    timestamptz,
  created_by        bigint REFERENCES sys_user (id),
  created_at        timestamptz  NOT NULL DEFAULT now(),
  updated_at        timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ad_write_campaign ON ad_write_request (campaign_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_write_status ON ad_write_request (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_write_connection ON ad_write_request (connection_id, created_at DESC);
