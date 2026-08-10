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
  ('llm.model', 'gpt-compatible', '默认模型标识', 1),
  ('llm.temperature', '0.3', '生成温度', 1)
ON CONFLICT DO NOTHING;
