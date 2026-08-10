# AI配置

| 属性 | 内容 |
| --- | --- |
| 模块 | 系统设置 |
| 功能 | AI配置 |
| 优先级 | P1 |
| 建议周次 | W4–W5 |
| 状态 | Done |
| 对齐 | ai_config；GET/PUT settings/ai-config |

---

## 1. 功能目标

管理员配置模型与基础提示策略参数。

## 2. 可行性 · 稳定性 · 扩展性

| 维度 | 要点 |
| --- | --- |
| 可行性 | 单行/单租户配置表。 |
| 稳定性 | 密钥类不回显明文；校验数值范围。 |
| 扩展性 | 多模型路由。 |

## 3. 数据与接口

| 类型 | 清单 |
| --- | --- |
| 表 | ai_config |
| API | GET/PUT /api/v1/settings/ai-config |
| Tool / Worker | Worker 读取配置 |

## 4. 任务拆分

### 4.1 后端（NestJS）

- 读写配置
- Worker 配置拉取

### 4.2 Agent Worker（如适用）

- 使用最新配置调用 LLM

### 4.3 前端（React）

- AI 配置表单对接

### 4.4 测试

- 非 admin 403

## 5. 验收标准

1. 可保存
2. Worker 生效（或重启后生效并文档说明）

## 6. 依赖与风险

| 项 | 内容 |
| --- | --- |
| 依赖 | 用户与权限；Agent Worker |
| 风险与对策 | 配置热更新复杂 → MVP 允许重启 |
| 预估工时 | 1 人日 |

## 7. 完成记录

- Done：验收通过
- 摘要：
  - 后端：`GET/PUT /settings/ai-config`（admin，密钥脱敏/加密）；`GET /settings/ai-config/runtime`（内部 Token，Worker 明文拉取）
  - 前端：设置 → AI 配置对接真实 API；深链 `?tab=ai`
  - Worker：调用前合并 Nest 运行时配置（约 30 秒缓存），失败回退 `.env`
