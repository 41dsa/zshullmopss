-- T3-04 自动执行闭环运行记录
CREATE TABLE IF NOT EXISTS auto_exec_run (
  id                   bigserial PRIMARY KEY,
  mode                 varchar(32)  NOT NULL,
  status               varchar(32)  NOT NULL DEFAULT 'pending',
  write_kind           varchar(32)  NOT NULL,
  product_id           bigint REFERENCES product (id),
  connection_id        bigint REFERENCES platform_connection (id),
  diagnosis_report_id  bigint REFERENCES diagnosis_report (id),
  task_id              bigint REFERENCES ops_task (id),
  write_request_id     bigint,
  error_message        varchar(512),
  input_json           jsonb,
  result_json          jsonb,
  created_by           bigint REFERENCES sys_user (id),
  confirmed_by         bigint REFERENCES sys_user (id),
  confirmed_at         timestamptz,
  created_at           timestamptz  NOT NULL DEFAULT now(),
  updated_at           timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auto_exec_status ON auto_exec_run (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auto_exec_product ON auto_exec_run (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auto_exec_task ON auto_exec_run (task_id);
