# AI商品诊断

| 属性 | 内容 |
| --- | --- |
| 模块 | 商品中心 |
| 功能 | AI商品诊断 |
| 优先级 | P0 |
| 建议周次 | W3 |
| 状态 | Done |
| 对齐 | analyze_product；诊断 ≤30s；复用规则 |

---

## 1. 功能目标

对指定商品异步生成含 problem/reason/suggestions/priority/evidence 的诊断报告并落库。

## 2. 可行性 · 稳定性 · 扩展性

| 维度 | 要点 |
| --- | --- |
| 可行性 | Worker 异步 + 前端轮询；短时窗复用。 |
| 稳定性 | 状态机 pending/running/succeeded/failed/reused；超时可重试。 |
| 扩展性 | 竞品数据可增强不影响主结构。 |

## 3. 数据与接口

| 类型 | 清单 |
| --- | --- |
| 表 | diagnosis_report, product_operation_log, audit_log |
| API | POST /products/{id}/diagnoses；GET 列表/详情 |
| Tool / Worker | analyze_product + 数据 Tools |

## 4. 任务拆分

### 4.1 后端（NestJS）

- 创建诊断任务、复用判断、查询接口

### 4.2 Agent Worker（如适用）

- 诊断编排与 schema 校验
- 审计

### 4.3 前端（React）

- 触发诊断、轮询、展示报告

### 4.4 测试

- 复用命中
- 失败可重试
- 耗时监控

## 5. 验收标准

1. 报告结构完整
2. high 进入首页摘要
3. ≤30s 目标可接受或有进度

## 6. 依赖与风险

| 项 | 内容 |
| --- | --- |
| 依赖 | 商品详情；Agent Worker；数据中心 |
| 风险与对策 | LLM 不稳 → Mock 诊断模式演示 |
| 预估工时 | 2.5–3.5 人日 |

## 7. 完成记录

- Done：2026-08-10 验收通过
- 摘要：
  1. `POST /api/v1/products/{id}/diagnoses`：短时窗复用（`DIAGNOSIS_REUSE_HOURS`，默认 6h）或调 Agent Worker 生成报告；写 `diagnosis_report` / `product_operation_log` / `audit_log`；失败可 `forceRefresh` 重试。
  2. `GET .../diagnoses` 历史列表、`GET /api/v1/diagnoses/{reportId}` 详情；商品详情仅展示 succeeded/reused。
  3. 商品中心「触发诊断 / 强制刷新」+ 证据与近期历史（商品名/编码/中文状态优先级）；复用/成功/失败有提示。
