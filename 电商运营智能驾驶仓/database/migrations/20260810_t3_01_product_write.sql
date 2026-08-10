-- T3-01 商品受控写入请求（Mock 本地镜像；非真实平台写）
CREATE TABLE IF NOT EXISTS product_write_request (
  id                bigserial PRIMARY KEY,
  product_id        bigint       NOT NULL REFERENCES product (id),
  connection_id     bigint       NOT NULL REFERENCES platform_connection (id),
  action_type       varchar(32)  NOT NULL,
  status            varchar(32)  NOT NULL DEFAULT 'preview',
  before_json       jsonb        NOT NULL,
  after_json        jsonb        NOT NULL,
  content_item_id   bigint REFERENCES content_item (id),
  adapter_name      varchar(64)  NOT NULL DEFAULT 'mock_write',
  applied_at        timestamptz,
  rolled_back_at    timestamptz,
  created_by        bigint REFERENCES sys_user (id),
  created_at        timestamptz  NOT NULL DEFAULT now(),
  updated_at        timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_product_write_product ON product_write_request (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_product_write_status ON product_write_request (status, created_at DESC);
