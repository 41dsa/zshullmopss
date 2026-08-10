-- T4-01 波次 A：外部工作流 Provider 目录字段（默认 local，不改变现网行为）
ALTER TABLE agent_catalog
  ADD COLUMN IF NOT EXISTS provider varchar(32) NOT NULL DEFAULT 'local';

ALTER TABLE agent_catalog
  ADD COLUMN IF NOT EXISTS provider_config jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE agent_catalog
  ADD COLUMN IF NOT EXISTS credential_ref varchar(128);

COMMENT ON COLUMN agent_catalog.provider IS 'local | coze | dify';
COMMENT ON COLUMN agent_catalog.provider_config IS '外部专家配置（不含密钥明文）';
COMMENT ON COLUMN agent_catalog.credential_ref IS '密钥槽位名，如 external_workflow.dify.api_key';

UPDATE agent_catalog
SET provider = 'local'
WHERE provider IS NULL OR provider = '';
