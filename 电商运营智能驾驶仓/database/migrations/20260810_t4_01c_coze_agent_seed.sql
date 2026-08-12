-- T4-01 波次 C：种子 Coze 专家（默认下架；需配置 workflowId + PAT 并开启 coze 总开关）
INSERT INTO agent_catalog (
  agent_code, name, description, tools_json, keywords_json,
  enabled, quota_daily, sort_order, provider, provider_config, credential_ref
)
VALUES (
  'coze_ops_assistant',
  'Coze 运营助手',
  '外部 Coze/扣子工作流；需配置 workflowId、PAT，并开启 external_workflow.coze.enabled',
  '[]'::jsonb,
  '["coze","扣子","工作流","外部"]'::jsonb,
  false,
  100,
  210,
  'coze',
  '{"workflowId":"","user":"cockpit-collab"}'::jsonb,
  'external_workflow.coze.api_key'
)
ON CONFLICT (agent_code) DO NOTHING;
