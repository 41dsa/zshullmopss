-- T3-05 多 Agent 自由协作运行与消息
CREATE TABLE IF NOT EXISTS agent_collab_run (
  id              bigserial PRIMARY KEY,
  status          varchar(32)  NOT NULL DEFAULT 'pending',
  question        text         NOT NULL,
  product_id      bigint REFERENCES product (id),
  session_id      bigint REFERENCES ai_session (id),
  plan_json       jsonb,
  result_json     jsonb,
  consensus_json  jsonb,
  error_message   varchar(512),
  created_by      bigint REFERENCES sys_user (id),
  created_at      timestamptz  NOT NULL DEFAULT now(),
  updated_at      timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agent_collab_run_status ON agent_collab_run (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_collab_run_session ON agent_collab_run (session_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_collab_message (
  id              bigserial PRIMARY KEY,
  run_id          bigint       NOT NULL REFERENCES agent_collab_run (id) ON DELETE CASCADE,
  round_no        int          NOT NULL DEFAULT 0,
  agent_code      varchar(64)  NOT NULL,
  role            varchar(32)  NOT NULL DEFAULT 'agent',
  content         text         NOT NULL,
  payload_json    jsonb,
  created_at      timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agent_collab_msg_run ON agent_collab_message (run_id, round_no, id);
