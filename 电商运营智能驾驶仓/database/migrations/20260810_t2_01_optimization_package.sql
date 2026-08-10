-- Phase 2 T2-01: 商品优化自动化（任务关联优化方案）
ALTER TABLE ops_task ADD COLUMN IF NOT EXISTS optimization_plan_id bigint REFERENCES optimization_plan (id);
CREATE INDEX IF NOT EXISTS idx_task_optimization_plan ON ops_task (optimization_plan_id);
