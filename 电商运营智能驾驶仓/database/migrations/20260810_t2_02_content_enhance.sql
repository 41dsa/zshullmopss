-- Phase 2 T2-02: 内容生成增强（增量，兼容已有库）
ALTER TABLE content_item ADD COLUMN IF NOT EXISTS version_no int NOT NULL DEFAULT 1;
ALTER TABLE content_item ADD COLUMN IF NOT EXISTS adoption_status varchar(16) NOT NULL DEFAULT 'pending';
ALTER TABLE content_item ADD COLUMN IF NOT EXISTS template_code varchar(64);
ALTER TABLE content_item ADD COLUMN IF NOT EXISTS tone_code varchar(32);
ALTER TABLE content_item ADD COLUMN IF NOT EXISTS adopted_at timestamptz;
ALTER TABLE content_item ADD COLUMN IF NOT EXISTS adopted_by bigint REFERENCES sys_user (id);

CREATE INDEX IF NOT EXISTS idx_content_product_type_version
  ON content_item (product_id, content_type, version_no DESC);
CREATE INDEX IF NOT EXISTS idx_content_adoption
  ON content_item (content_type, adoption_status, created_at DESC);
