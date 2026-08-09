# Agent-Worker脚手架

| 属性 | 内容 |
| --- | --- |
| 模块 | 工程基建 |
| 功能 | Agent-Worker脚手架 |
| 优先级 | P0 |
| 建议周次 | W0 |
| 状态 | Done |
| 对齐 | 概要设计 AI Worker；README agent-worker |

---

## 1. 功能目标

搭建 FastAPI Worker：健康检查、内部鉴权、Orchestrator/Agent/Tool 空实现、LLM Client 配置入口。

## 2. 可行性 · 稳定性 · 扩展性

| 维度 | 要点 |
| --- | --- |
| 可行性 | Python FastAPI + LLM HTTP 调用成熟；与 Nest 通过内部 API 协作。 |
| 稳定性 | 超时/重试中间件；禁止未授权外部调用；日志脱敏。 |
| 扩展性 | Agent/Tool 注册表模式，便于 Phase 3 插拔。 |

## 3. 数据与接口

| 类型 | 清单 |
| --- | --- |
| 表 | 经 Nest 或受控仓储访问；本服务不直接乱写 |
| API | 内部：/health、/v1/diagnose、/v1/assistant、/v1/content（占位） |
| Tool / Worker | Tool 白名单骨架（仅查询/分析/内容/任务） |

## 4. 任务拆分

### 4.1 后端（NestJS）

- Nest 侧预留调用 Worker 的 HttpService 封装

### 4.2 Agent Worker（如适用）

- FastAPI 工程 + requirements
- Orchestrator 空路由
- LLM 配置从环境变量读取

### 4.3 前端（React）

- 无

### 4.4 测试

- /health 200
- 未鉴权拒绝

## 5. 验收标准

1. Worker :8000 可启动
2. 内部鉴权生效
3. 无平台写 Tool

## 6. 依赖与风险

| 项 | 内容 |
| --- | --- |
| 依赖 | 后端脚手架与统一契约 |
| 风险与对策 | LLM Key 缺失 → 提供 Mock LLM 模式 |
| 预估工时 | 1 人日 |

## 7. 完成记录

- Done：2026-08-10 验收通过
- 摘要：
  - 已搭建 `agent-worker/` FastAPI：`/health`、内部鉴权、`/v1/diagnose|assistant|content|tools`、Orchestrator/LLM(mock)/Tool 白名单骨架；Nest 侧 `AgentWorkerClient` 已接入。
  - 验收：`curl /health`；无 Token 调 `/v1/assistant` 应 401；带 `x-internal-token` 应 200；Tool 目录无平台写操作。
