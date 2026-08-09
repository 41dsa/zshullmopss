# Docker与数据库初始化

| 属性 | 内容 |
| --- | --- |
| 模块 | 工程基建 |
| 功能 | Docker与数据库初始化 |
| 优先级 | P0 |
| 建议周次 | W0 |
| 状态 | Done |
| 对齐 | README 基础设施；详细设计 §1 24 表 |

---

## 1. 功能目标

提供可一键启动的 PostgreSQL + Redis，并初始化 24 张表与角色/指标种子，保证本地联调可重复。

## 2. 可行性 · 稳定性 · 扩展性

| 维度 | 要点 |
| --- | --- |
| 可行性 | Docker Compose 成熟；schema 已由详细设计定义，可直接落 SQL。 |
| 稳定性 | 初始化脚本幂等或文档化重建步骤；种子数据与演示账号固定。 |
| 扩展性 | 表含 connection_id；后续多平台无需推翻库结构。 |

## 3. 数据与接口

| 类型 | 清单 |
| --- | --- |
| 表 | 全部 24 表；seed：sys_role、metric_definition、演示用户 |
| API | 无（基建） |
| Tool / Worker | docker-compose.yml；database/schema.sql；database/seed.sql |

## 4. 任务拆分

### 4.1 后端（NestJS）

- 编写 compose 与健康检查
- 首次启动挂载 schema/seed

### 4.2 Agent Worker（如适用）

- 无

### 4.3 前端（React）

- 无

### 4.4 测试

- compose up 后可连接 DB/Redis
- 表数量与关键索引存在

## 5. 验收标准

1. `docker compose up -d` 成功
2. 24 表存在且角色种子可查
3. 重建步骤文档化

## 6. 依赖与风险

| 项 | 内容 |
| --- | --- |
| 依赖 | 无 |
| 风险与对策 | 本机 Docker 未装 → 提供安装说明 |
| 预估工时 | 0.5–1 人日 |

## 7. 完成记录

- Done：2026-08-10 验收通过
- 摘要：
  1. 已新增 `docker-compose.yml`（PostgreSQL 15 + Redis 7，项目名 `cockpit`）
  2. 已新增 `database/schema.sql`（24 张表，对齐详细设计）
  3. 已新增 `database/seed.sql`（四角色、四演示账号、指标口径、AI 配置）
  4. 已新增 `database/README.md`（启动/重建/自检说明）
  5. 本地已验证：`table_count=24`，角色/用户种子齐全，Redis `PONG`
  6. 生产说明：Redis/Postgres 生产用托管或编排服务，不必在应用机手装
