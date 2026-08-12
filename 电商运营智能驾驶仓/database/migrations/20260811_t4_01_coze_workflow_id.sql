-- T4-01：Coze 改用 workflowId（兼容：把已填 botId 升迁为 workflowId）
UPDATE agent_catalog
SET
  provider_config = (
    COALESCE(provider_config, '{}'::jsonb)
    - 'botId'
    - 'bot_id'
  ) || jsonb_build_object(
    'workflowId',
    COALESCE(
      NULLIF(provider_config->>'workflowId', ''),
      NULLIF(provider_config->>'workflow_id', ''),
      NULLIF(provider_config->>'botId', ''),
      NULLIF(provider_config->>'bot_id', ''),
      ''
    )
  ),
  description = CASE
    WHEN agent_code = 'coze_ops_assistant' THEN
      '外部 Coze/扣子工作流；需配置 workflowId、PAT，并开启 external_workflow.coze.enabled'
    ELSE description
  END,
  updated_at = now()
WHERE provider = 'coze';
