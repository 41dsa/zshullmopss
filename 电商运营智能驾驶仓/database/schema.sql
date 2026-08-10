-- 电商运营智能驾驶舱 V1 — 表结构（对齐详细设计 §1）
-- 金额单位：分（bigint）；时间：timestamptz（UTC）

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ========== M1 用户与权限 ==========
CREATE TABLE IF NOT EXISTS sys_user (
  id              bigserial PRIMARY KEY,
  username        varchar(64)  NOT NULL,
  password_hash   varchar(255) NOT NULL,
  display_name    varchar(64)  NOT NULL,
  status          smallint     NOT NULL DEFAULT 1,
  created_at      timestamptz  NOT NULL DEFAULT now(),
  updated_at      timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_sys_user_username ON sys_user (username);
CREATE INDEX IF NOT EXISTS idx_sys_user_status ON sys_user (status);

CREATE TABLE IF NOT EXISTS sys_role (
  id           bigserial PRIMARY KEY,
  role_code    varchar(32)  NOT NULL,
  role_name    varchar(64)  NOT NULL,
  description  varchar(255),
  created_at   timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_sys_role_code ON sys_role (role_code);

CREATE TABLE IF NOT EXISTS sys_user_role (
  id          bigserial PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES sys_user (id),
  role_id     bigint      NOT NULL REFERENCES sys_role (id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_sys_user_role ON sys_user_role (user_id, role_id);
CREATE INDEX IF NOT EXISTS idx_sys_user_role_role ON sys_user_role (role_id);

-- ========== M2 平台接入 ==========
CREATE TABLE IF NOT EXISTS platform_connection (
  id                   bigserial PRIMARY KEY,
  platform_code        varchar(32)  NOT NULL,
  store_name           varchar(128),
  store_external_id    varchar(64),
  auth_credential_enc  text         NOT NULL,
  sync_enabled         boolean      NOT NULL DEFAULT true,
  connection_status    varchar(32)  NOT NULL DEFAULT 'disconnected',
  last_sync_at         timestamptz,
  last_sync_status     varchar(32),
  last_error_message   varchar(512),
  created_by           bigint       NOT NULL REFERENCES sys_user (id),
  created_at           timestamptz  NOT NULL DEFAULT now(),
  updated_at           timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_platform_connection_code ON platform_connection (platform_code);
CREATE INDEX IF NOT EXISTS idx_platform_connection_status ON platform_connection (connection_status);

CREATE TABLE IF NOT EXISTS platform_sync_job (
  id             bigserial PRIMARY KEY,
  connection_id  bigint      NOT NULL REFERENCES platform_connection (id),
  job_type       varchar(32) NOT NULL,
  status         varchar(32) NOT NULL DEFAULT 'pending',
  started_at     timestamptz,
  finished_at    timestamptz,
  stats_json     jsonb,
  error_message  varchar(512),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sync_job_connection_created ON platform_sync_job (connection_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sync_job_status ON platform_sync_job (status);

-- ========== M3 数据中心 ==========
CREATE TABLE IF NOT EXISTS metric_definition (
  id               bigserial PRIMARY KEY,
  metric_code      varchar(64) NOT NULL,
  metric_name      varchar(64) NOT NULL,
  definition_text  text        NOT NULL,
  unit             varchar(32),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_metric_definition_code ON metric_definition (metric_code);

CREATE TABLE IF NOT EXISTS sales_daily_stat (
  id                  bigserial PRIMARY KEY,
  connection_id       bigint      NOT NULL REFERENCES platform_connection (id),
  stat_date           date        NOT NULL,
  gmv_cent            bigint      NOT NULL DEFAULT 0,
  gross_profit_cent   bigint      NOT NULL DEFAULT 0,
  product_sales_qty   bigint      NOT NULL DEFAULT 0,
  data_updated_at     timestamptz NOT NULL DEFAULT now(),
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_sales_daily ON sales_daily_stat (connection_id, stat_date);
CREATE INDEX IF NOT EXISTS idx_sales_daily_date ON sales_daily_stat (stat_date);

CREATE TABLE IF NOT EXISTS order_daily_stat (
  id                    bigserial PRIMARY KEY,
  connection_id         bigint      NOT NULL REFERENCES platform_connection (id),
  stat_date             date        NOT NULL,
  order_count           bigint      NOT NULL DEFAULT 0,
  avg_order_value_cent  bigint,
  data_updated_at       timestamptz NOT NULL DEFAULT now(),
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_order_daily ON order_daily_stat (connection_id, stat_date);

CREATE TABLE IF NOT EXISTS traffic_daily_stat (
  id               bigserial PRIMARY KEY,
  connection_id    bigint      NOT NULL REFERENCES platform_connection (id),
  stat_date        date        NOT NULL,
  pv               bigint      NOT NULL DEFAULT 0,
  uv               bigint,
  search_traffic   bigint,
  click_count      bigint,
  data_updated_at  timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_traffic_daily ON traffic_daily_stat (connection_id, stat_date);

CREATE TABLE IF NOT EXISTS product (
  id                   bigserial PRIMARY KEY,
  connection_id        bigint       NOT NULL REFERENCES platform_connection (id),
  external_product_id  varchar(64)  NOT NULL,
  product_name         varchar(256) NOT NULL,
  category_name        varchar(128),
  price_cent           bigint,
  ai_score             numeric(5,2),
  status               varchar(32)  NOT NULL DEFAULT 'on_sale',
  raw_json             jsonb,
  created_at           timestamptz  NOT NULL DEFAULT now(),
  updated_at           timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_product_external ON product (connection_id, external_product_id);
CREATE INDEX IF NOT EXISTS idx_product_name ON product (product_name);
CREATE INDEX IF NOT EXISTS idx_product_ai_score ON product (ai_score DESC);

CREATE TABLE IF NOT EXISTS product_daily_stat (
  id                  bigserial PRIMARY KEY,
  product_id          bigint       NOT NULL REFERENCES product (id),
  stat_date           date         NOT NULL,
  sales_amount_cent   bigint       NOT NULL DEFAULT 0,
  sales_qty           bigint       NOT NULL DEFAULT 0,
  conversion_rate     numeric(8,4),
  search_traffic      bigint,
  click_rate          numeric(8,4),
  trend_flag          varchar(8),
  data_updated_at     timestamptz  NOT NULL DEFAULT now(),
  created_at          timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_product_daily ON product_daily_stat (product_id, stat_date);
CREATE INDEX IF NOT EXISTS idx_product_daily_amount ON product_daily_stat (stat_date, sales_amount_cent DESC);
CREATE INDEX IF NOT EXISTS idx_product_daily_qty ON product_daily_stat (stat_date, sales_qty DESC);

CREATE TABLE IF NOT EXISTS product_review_summary (
  id            bigserial PRIMARY KEY,
  product_id    bigint      NOT NULL REFERENCES product (id),
  rating_avg    numeric(3,2),
  review_count  bigint,
  summary_text  text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_product_review ON product_review_summary (product_id);

CREATE TABLE IF NOT EXISTS competitor_snapshot (
  id                     bigserial PRIMARY KEY,
  product_id             bigint      NOT NULL REFERENCES product (id),
  competitor_name        varchar(128),
  competitor_price_cent  bigint,
  snapshot_json          jsonb,
  captured_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_competitor_product_captured ON competitor_snapshot (product_id, captured_at DESC);

-- ========== M6 诊断 / 方案 ==========
CREATE TABLE IF NOT EXISTS diagnosis_report (
  id                  bigserial PRIMARY KEY,
  product_id          bigint       NOT NULL REFERENCES product (id),
  range_start         date,
  range_end           date,
  problem             varchar(512) NOT NULL,
  reason_json         jsonb        NOT NULL,
  suggestions_json    jsonb        NOT NULL,
  priority            varchar(16)  NOT NULL,
  evidence_json       jsonb,
  status              varchar(32)  NOT NULL DEFAULT 'succeeded',
  reuse_of_report_id  bigint REFERENCES diagnosis_report (id),
  created_by          bigint REFERENCES sys_user (id),
  created_at          timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_diagnosis_product_created ON diagnosis_report (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_priority_created ON diagnosis_report (priority, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_high_home ON diagnosis_report (priority, created_at DESC) WHERE priority = 'high';

CREATE TABLE IF NOT EXISTS optimization_plan (
  id                   bigserial PRIMARY KEY,
  diagnosis_report_id  bigint       NOT NULL REFERENCES diagnosis_report (id),
  product_id           bigint       NOT NULL REFERENCES product (id),
  plan_title           varchar(256) NOT NULL,
  plan_content_json    jsonb        NOT NULL,
  created_by           bigint REFERENCES sys_user (id),
  created_at           timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_opt_plan_product ON optimization_plan (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_opt_plan_diagnosis ON optimization_plan (diagnosis_report_id);

CREATE TABLE IF NOT EXISTS product_operation_log (
  id            bigserial PRIMARY KEY,
  product_id    bigint       NOT NULL REFERENCES product (id),
  operator_id   bigint REFERENCES sys_user (id),
  action_type   varchar(64)  NOT NULL,
  action_detail varchar(512),
  ref_id        bigint,
  created_at    timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_product_op_log ON product_operation_log (product_id, created_at DESC);

-- ========== Phase 3A 受控写入 ==========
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

-- ========== M7 内容 ==========
CREATE TABLE IF NOT EXISTS content_item (
  id                   bigserial PRIMARY KEY,
  product_id           bigint      NOT NULL REFERENCES product (id),
  content_type         varchar(32) NOT NULL,
  content_text         text        NOT NULL,
  variant_no           smallint    NOT NULL DEFAULT 1,
  source               varchar(32) NOT NULL,
  diagnosis_report_id  bigint REFERENCES diagnosis_report (id),
  created_by           bigint REFERENCES sys_user (id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  version_no           int         NOT NULL DEFAULT 1,
  adoption_status      varchar(16) NOT NULL DEFAULT 'pending',
  template_code        varchar(64),
  tone_code            varchar(32),
  adopted_at           timestamptz,
  adopted_by           bigint REFERENCES sys_user (id)
);
CREATE INDEX IF NOT EXISTS idx_content_product_type ON content_item (product_id, content_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_product_type_version ON content_item (product_id, content_type, version_no DESC);
CREATE INDEX IF NOT EXISTS idx_content_adoption ON content_item (content_type, adoption_status, created_at DESC);

-- ========== M5 助手（先建会话，任务可引用） ==========
CREATE TABLE IF NOT EXISTS ai_session (
  id          bigserial PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES sys_user (id),
  scene_code  varchar(64),
  title       varchar(128),
  status      varchar(32) NOT NULL DEFAULT 'active',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_session_user ON ai_session (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_message (
  id               bigserial PRIMARY KEY,
  session_id       bigint      NOT NULL REFERENCES ai_session (id),
  role             varchar(16) NOT NULL,
  content          text        NOT NULL,
  structured_json  jsonb,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_message_session ON ai_message (session_id, created_at);

-- ========== M8 任务 ==========
CREATE TABLE IF NOT EXISTS ops_task (
  id                   bigserial PRIMARY KEY,
  title                varchar(256) NOT NULL,
  description          text,
  source               varchar(32)  NOT NULL,
  priority             varchar(16)  NOT NULL DEFAULT 'medium',
  status               varchar(32)  NOT NULL DEFAULT 'todo',
  assignee_id          bigint REFERENCES sys_user (id),
  creator_id           bigint REFERENCES sys_user (id),
  due_at               timestamptz,
  progress_percent     smallint     NOT NULL DEFAULT 0,
  product_id           bigint REFERENCES product (id),
  diagnosis_report_id  bigint REFERENCES diagnosis_report (id),
  ai_session_id        bigint REFERENCES ai_session (id),
  optimization_plan_id bigint REFERENCES optimization_plan (id),
  remind_sent          boolean      NOT NULL DEFAULT false,
  approver_id          bigint REFERENCES sys_user (id),
  review_entered_at    timestamptz,
  reject_reason        varchar(500),
  approval_step        smallint     NOT NULL DEFAULT 0,
  approval_escalated   boolean      NOT NULL DEFAULT false,
  created_at           timestamptz  NOT NULL DEFAULT now(),
  updated_at           timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_task_status_due ON ops_task (status, due_at);
CREATE INDEX IF NOT EXISTS idx_task_assignee_status ON ops_task (assignee_id, status);
CREATE INDEX IF NOT EXISTS idx_task_source ON ops_task (source);
CREATE INDEX IF NOT EXISTS idx_task_optimization_plan ON ops_task (optimization_plan_id);
CREATE INDEX IF NOT EXISTS idx_task_due_remind ON ops_task (due_at) WHERE remind_sent = false AND status <> 'done';
CREATE INDEX IF NOT EXISTS idx_task_review_entered ON ops_task (status, review_entered_at)
  WHERE status = 'pending_review';

CREATE TABLE IF NOT EXISTS ops_task_step (
  id            bigserial PRIMARY KEY,
  task_id       bigint       NOT NULL REFERENCES ops_task (id) ON DELETE CASCADE,
  step_order    smallint     NOT NULL,
  step_content  varchar(512) NOT NULL,
  is_done       boolean      NOT NULL DEFAULT false,
  done_at       timestamptz,
  created_at    timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_task_step_order ON ops_task_step (task_id, step_order);
CREATE INDEX IF NOT EXISTS idx_task_step_task ON ops_task_step (task_id);

-- Phase 2 T2-03：审批步骤（支持多级）
CREATE TABLE IF NOT EXISTS ops_task_approval (
  id            bigserial PRIMARY KEY,
  task_id       bigint       NOT NULL REFERENCES ops_task (id) ON DELETE CASCADE,
  step_order    smallint     NOT NULL,
  approver_id   bigint REFERENCES sys_user (id),
  role_hint     varchar(32),
  status        varchar(16)  NOT NULL DEFAULT 'pending',
  comment       varchar(500),
  acted_by      bigint REFERENCES sys_user (id),
  acted_at      timestamptz,
  created_at    timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_task_approval_step ON ops_task_approval (task_id, step_order);
CREATE INDEX IF NOT EXISTS idx_task_approval_task_status ON ops_task_approval (task_id, status);

CREATE TABLE IF NOT EXISTS site_notification (
  id          bigserial PRIMARY KEY,
  user_id     bigint       NOT NULL REFERENCES sys_user (id),
  title       varchar(128) NOT NULL,
  content     varchar(512) NOT NULL,
  notify_type varchar(32)  NOT NULL,
  ref_type    varchar(32),
  ref_id      bigint,
  is_read     boolean      NOT NULL DEFAULT false,
  created_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notify_user_read_created ON site_notification (user_id, is_read, created_at DESC);

-- ========== M9 设置与审计 ==========
CREATE TABLE IF NOT EXISTS ai_config (
  id            bigserial PRIMARY KEY,
  config_key    varchar(64)  NOT NULL,
  config_value  text         NOT NULL,
  description   varchar(255),
  updated_by    bigint REFERENCES sys_user (id),
  updated_at    timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_ai_config_key ON ai_config (config_key);

CREATE TABLE IF NOT EXISTS audit_log (
  id                   bigserial PRIMARY KEY,
  user_id              bigint REFERENCES sys_user (id),
  action               varchar(64) NOT NULL,
  module               varchar(64) NOT NULL,
  trace_id             varchar(64),
  input_summary        text,
  tool_result_summary  text,
  output_summary       text,
  success              boolean     NOT NULL DEFAULT true,
  created_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_user_created ON audit_log (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_module_created ON audit_log (module, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_trace ON audit_log (trace_id);
