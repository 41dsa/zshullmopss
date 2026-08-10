-- T4-01 波次 B：种子 Dify 专家（默认下架；开启 Dify 总开关并上架后参与协作）
INSERT INTO agent_catalog (
  agent_code, name, description, tools_json, keywords_json,
  enabled, quota_daily, sort_order, provider, provider_config, credential_ref
)
VALUES (
  'dify_ops_assistant',
  'Dify 运营助手',
  '外部 Dify（无感约定）：Chat 默认；App Key 选应用；协作问题自动写入 query',
  '[]'::jsonb,
  '["dify","工作流","外部","运营"]'::jsonb,
  false,
  100,
  200,
  'dify',
  '{"mode":"chat","user":"cockpit-collab"}'::jsonb,
  'external_workflow.dify.api_key'
)
ON CONFLICT (agent_code) DO NOTHING;
