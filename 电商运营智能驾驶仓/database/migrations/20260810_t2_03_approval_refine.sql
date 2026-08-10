-- Phase 2 T2-03: 审批流程细化（增量，兼容已有库）
ALTER TABLE ops_task ADD COLUMN IF NOT EXISTS approver_id bigint REFERENCES sys_user (id);
ALTER TABLE ops_task ADD COLUMN IF NOT EXISTS review_entered_at timestamptz;
ALTER TABLE ops_task ADD COLUMN IF NOT EXISTS reject_reason varchar(500);
ALTER TABLE ops_task ADD COLUMN IF NOT EXISTS approval_step smallint NOT NULL DEFAULT 0;
ALTER TABLE ops_task ADD COLUMN IF NOT EXISTS approval_escalated boolean NOT NULL DEFAULT false;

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
CREATE INDEX IF NOT EXISTS idx_task_review_entered ON ops_task (status, review_entered_at)
  WHERE status = 'pending_review';
