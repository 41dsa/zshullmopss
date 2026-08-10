# 多 Agent 自由协作

| 属性 | 内容 |
| --- | --- |
| 模块 | Agent Runtime / AI 运营助手 |
| 功能 | 多 Agent 自由协作（T3-05） |
| 阶段 | Phase 3 · 波次 3C |
| 优先级 | P0 |
| 状态 | Done |
| 对齐 | 系统开发计划 V1 §14.3 T3-05；固定五场景保留；协作路径可插拔 |

---

## 1. 功能目标

突破固定场景 Tool 编排：对非固定五场景问题，由 Planner 动态选定专家 Agent，经 Agent 间消息协作并消解冲突，产出可读结论与协作轨迹。不经 Agent 写 Tool；平台写仍走 Nest Mock 通道。

## 2. 可行性 · 稳定性 · 扩展性

| 维度 | 要点 |
| --- | --- |
| 可行性 | Worker 新增 `/v1/collaborate`；复用读 Tool；Nest 落库协作 run。 |
| 稳定性 | `agent_collab.enabled` 可关；`max_rounds` 限步；写动作仍禁止。 |
| 扩展性 | Agent 注册表可扩至 T3-06 市场。 |

## 3. 数据与接口

| 类型 | 清单 |
| --- | --- |
| 表 | `agent_collab_run` · `agent_collab_message` |
| 配置 | `agent_collab.enabled` / `max_rounds` |
| API | Nest `GET/POST /api/v1/agent-collab/*`；Worker `POST /v1/collaborate` |
| UI | AI 助手「多 Agent 协作」；设置开关 |

## 4. 验收标准

1. 固定五场景路由仍可用，互不影响  
2. 协作路径可动态规划 ≥2 专家 Agent 并产生消息轨迹  
3. 冲突消解后给出共识结论（可 Mock）  
4. Agent Tool 不含平台写；审计 `agent_collab.*`  
5. 关闭 `agent_collab.enabled` 后协作接口拒绝  

## 5. 依赖与风险

| 项 | 内容 |
| --- | --- |
| 依赖 | Agent-Worker 脚手架 Done；助手会话 Done |
| 风险 | 轮次失控 → max_rounds；误写 → Tool 白名单禁止写 |
| 预估工时 | 3 人日 |

## 6. 完成记录

- Done（2026-08-10）：`agent_collab_run`/`agent_collab_message`；Worker `/v1/collaborate` 动态规划+消息+冲突消解；Nest API；设置开关；AI 助手协作入口与轨迹；验收通过
