# Agent 市场

| 属性 | 内容 |
| --- | --- |
| 模块 | 平台层 / AI 运营助手 |
| 功能 | Agent 市场（T3-06） |
| 阶段 | Phase 3 · 波次 3C |
| 优先级 | P0 |
| 状态 | Done |
| 对齐 | 系统开发计划 V1 §14.3 T3-06；依赖 T3-05 协作运行时 |

---

## 1. 功能目标

管理员可注册/发现/上下架协作专家 Agent，并配置日调用配额。多 Agent 协作仅选用「已启用且未超配额」的专家；不含平台写 Tool。

## 2. 可行性 · 稳定性 · 扩展性

| 维度 | 要点 |
| --- | --- |
| 可行性 | 将 T3-05 `SPECIALIST_REGISTRY` 外置为 `agent_catalog`；协作前过滤。 |
| 稳定性 | 下架即不可规划；配额耗尽跳过；Worker 拉取失败回退本地默认启用集。 |
| 扩展性 | 可扩自定义 Agent 元数据与计费字段；外部 Coze/Dify 见 [外部工作流平台接入.md](./外部工作流平台接入.md)。 |

## 3. 数据与接口

| 类型 | 清单 |
| --- | --- |
| 表 | `agent_catalog` · `agent_usage_daily` |
| API | Nest `/api/v1/agent-market/*`；内部 enabled 目录供 Worker |
| UI | 设置页「Agent 市场」Tab（admin） |

## 4. 验收标准

1. 管理员可上下架专家 Agent  
2. 下架后协作规划不再选用该 Agent  
3. 日配额耗尽后该 Agent 不可再被选用  
4. 审计 `agent_market.*`  
5. 不含平台写 Tool  

## 5. 依赖与风险

| 项 | 内容 |
| --- | --- |
| 依赖 | T3-05 Done |
| 风险 | 全下架导致协作失败 → 至少保留提示/拒绝并说明 |
| 预估工时 | 2 人日 |

## 6. 完成记录

- 2026-08-10：落地 `agent_catalog` / `agent_usage_daily`、Nest `/api/v1/agent-market/*`、
  协作路径按启用+配额过滤、设置页「Agent 市场」Tab；验收通过 Done。
