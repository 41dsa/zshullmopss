-- 种子数据：角色、指标口径、演示账号（密码均为 Passw0rd!）
-- bcrypt: $2b$10$0DSid0koCg3QZ/iJIq0XAeh8gf6Qxv0w51BSbc0vSN.xHoUY5S2YG

INSERT INTO sys_role (id, role_code, role_name, description) VALUES
  (1, 'operator', '运营人员', '查看数据、使用 AI、生成内容、创建/执行任务'),
  (2, 'ops_lead', '运营主管', '全部数据、团队任务、审批 AI 建议'),
  (3, 'boss', '老板管理者', '经营驾驶舱只读为主'),
  (4, 'admin', '管理员', '平台连接、权限管理、AI 配置、日志查看')
ON CONFLICT DO NOTHING;

SELECT setval(pg_get_serial_sequence('sys_role', 'id'), (SELECT COALESCE(MAX(id), 1) FROM sys_role));

INSERT INTO sys_user (id, username, password_hash, display_name, status) VALUES
  (1, 'admin', '$2b$10$0DSid0koCg3QZ/iJIq0XAeh8gf6Qxv0w51BSbc0vSN.xHoUY5S2YG', '管理员', 1),
  (2, 'liujie', '$2b$10$0DSid0koCg3QZ/iJIq0XAeh8gf6Qxv0w51BSbc0vSN.xHoUY5S2YG', '刘洁', 1),
  (3, 'operator1', '$2b$10$0DSid0koCg3QZ/iJIq0XAeh8gf6Qxv0w51BSbc0vSN.xHoUY5S2YG', '运营小王', 1),
  (4, 'boss1', '$2b$10$0DSid0koCg3QZ/iJIq0XAeh8gf6Qxv0w51BSbc0vSN.xHoUY5S2YG', '老板', 1)
ON CONFLICT DO NOTHING;

SELECT setval(pg_get_serial_sequence('sys_user', 'id'), (SELECT COALESCE(MAX(id), 1) FROM sys_user));

INSERT INTO sys_user_role (user_id, role_id) VALUES
  (1, 4),
  (2, 2),
  (2, 1),
  (3, 1),
  (4, 3)
ON CONFLICT DO NOTHING;

INSERT INTO metric_definition (metric_code, metric_name, definition_text, unit) VALUES
  ('gmv', 'GMV', '统计周期内成交总额（含运费策略按平台口径）', '元'),
  ('order_count', '订单数', '有效订单数量（剔除已取消）', '笔'),
  ('gross_profit', '毛利', 'GMV - 商品成本（不含推广费）', '元'),
  ('conversion_rate', '转化率', '支付订单数 / 商品访客数', '%')
ON CONFLICT (metric_code) DO NOTHING;

INSERT INTO ai_config (config_key, config_value, description, updated_by) VALUES
  ('llm.mode', 'http', '调用模式：mock | http（无 Key 时 Worker 仍回退 mock）', 1),
  ('llm.model', 'deepseek-chat', '默认模型标识', 1),
  ('llm.temperature', '0.3', '生成温度（0–2）', 1),
  ('llm.base_url', '', 'OpenAI 兼容接口 Base URL', 1),
  ('llm.api_key', '', 'API Key（加密存储，接口不回传明文）', 1),
  ('llm.timeout_seconds', '30', 'LLM 请求超时秒数', 1)
ON CONFLICT (config_key) DO NOTHING;

-- 今日任务演示数据（可重复执行：按标题去重）
INSERT INTO ops_task (
  title, description, source, priority, status, assignee_id, creator_id,
  due_at, progress_percent
)
SELECT * FROM (VALUES
  (
    '审核 12 个商品的 AI 生成详情文案',
    '内容中心已生成标题与详情，待运营确认后发布。',
    'ai_suggestion',
    'high',
    'todo',
    3::bigint,
    2::bigint,
    ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date + TIME '18:00') AT TIME ZONE 'Asia/Shanghai',
    0::smallint
  ),
  (
    '复盘抖音闪购定价策略',
    '对照竞品价差，输出调价建议并提交主管。',
    'manual',
    'high',
    'in_progress',
    3::bigint,
    2::bigint,
    ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date + TIME '20:00') AT TIME ZONE 'Asia/Shanghai',
    40::smallint
  ),
  (
    '确认补货订单 — SKU-3301',
    '向供应商确认 300 件到仓时间。',
    'ai_auto',
    'medium',
    'todo',
    2::bigint,
    2::bigint,
    ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date + TIME '16:00') AT TIME ZONE 'Asia/Shanghai',
    10::smallint
  ),
  (
    '更新小红书店铺运费模板',
    '非今日截止，用于验证今日列表过滤。',
    'manual',
    'medium',
    'todo',
    3::bigint,
    2::bigint,
    ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date + INTERVAL '2 day' + TIME '12:00') AT TIME ZONE 'Asia/Shanghai',
    0::smallint
  ),
  (
    '跟进逾期售后工单 — 站内提醒验收',
    '截止已过，用于验收任务到期站内提醒（remind_sent 初始为 false）。',
    'manual',
    'high',
    'todo',
    3::bigint,
    2::bigint,
    ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date - INTERVAL '1 day' + TIME '10:00') AT TIME ZONE 'Asia/Shanghai',
    0::smallint
  ),
  (
    '调价建议待主管审批',
    '无线耳机 Pro 调价方案，等待运营主管审批。',
    'ai_suggestion',
    'high',
    'pending_review',
    3::bigint,
    2::bigint,
    ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date + TIME '22:00') AT TIME ZONE 'Asia/Shanghai',
    80::smallint
  ),
  (
    '配置拼多多 API 同步设置',
    '已完成库存同步 Webhook 地址更新。',
    'manual',
    'low',
    'done',
    3::bigint,
    2::bigint,
    ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date - INTERVAL '1 day' + TIME '12:00') AT TIME ZONE 'Asia/Shanghai',
    100::smallint
  )
) AS v(title, description, source, priority, status, assignee_id, creator_id, due_at, progress_percent)
WHERE NOT EXISTS (
  SELECT 1 FROM ops_task t WHERE t.title = v.title
);

INSERT INTO ops_task_step (task_id, step_order, step_content, is_done)
SELECT t.id, s.step_order, s.step_content, s.is_done
FROM ops_task t
JOIN (VALUES
  ('审核 12 个商品的 AI 生成详情文案', 1, '抽检 3 条文案质量', false),
  ('审核 12 个商品的 AI 生成详情文案', 2, '标记可发布清单', false),
  ('复盘抖音闪购定价策略', 1, '导出近 7 日价差', true),
  ('复盘抖音闪购定价策略', 2, '提交调价建议', false),
  ('确认补货订单 — SKU-3301', 1, '联系供应商确认交期', false),
  ('调价建议待主管审批', 1, '整理调价依据', true),
  ('调价建议待主管审批', 2, '提交主管审批', true),
  ('配置拼多多 API 同步设置', 1, '更新 Webhook', true)
) AS s(title, step_order, step_content, is_done)
  ON t.title = s.title
WHERE NOT EXISTS (
  SELECT 1 FROM ops_task_step st WHERE st.task_id = t.id AND st.step_order = s.step_order
);

-- 商品详情七大模块演示：评价 / 方案 / 操作记录（可重复执行）
INSERT INTO product_review_summary (product_id, rating_avg, review_count, summary_text)
SELECT p.id, 4.60, 128, '音质与续航获好评，部分买家反馈充电仓轻微异响。'
FROM product p
WHERE p.external_product_id = 'MOCK-1002'
  AND NOT EXISTS (
    SELECT 1 FROM product_review_summary r WHERE r.product_id = p.id
  );

INSERT INTO optimization_plan (diagnosis_report_id, product_id, plan_title, plan_content_json, created_by)
SELECT d.id, d.product_id, '调价并对齐竞品卖点',
  '{"steps":["核对近 7 日价差","主图补充场景卖点","观察 48 小时转化"],"ownerHint":"运营"}'::jsonb,
  2
FROM diagnosis_report d
WHERE d.product_id = (SELECT id FROM product WHERE external_product_id = 'MOCK-1002' LIMIT 1)
  AND NOT EXISTS (
    SELECT 1 FROM optimization_plan op WHERE op.product_id = d.product_id
  )
ORDER BY d.created_at DESC
LIMIT 1;

INSERT INTO product_operation_log (product_id, operator_id, action_type, action_detail, ref_id)
SELECT p.id, 2, 'view_detail', '查看商品详情（演示数据）', NULL
FROM product p
WHERE p.external_product_id = 'MOCK-1002'
  AND NOT EXISTS (
    SELECT 1 FROM product_operation_log l
    WHERE l.product_id = p.id AND l.action_type = 'view_detail'
  );
