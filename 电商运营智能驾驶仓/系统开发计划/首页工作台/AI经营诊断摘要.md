# AI经营诊断摘要

| 属性 | 内容 |
| --- | --- |
| 模块 | 首页工作台 |
| 功能 | AI经营诊断摘要 |
| 优先级 | P0 |
| 建议周次 | W2–W3 |
| 状态 | Done |
| 对齐 | PRD 高优诊断；GET /dashboard/diagnosis-highlights；Agent `/v1/diagnose` |

---

## 1. 功能目标

展示 high 优先级诊断摘要，回答「哪里有问题」；无报告或刷新时经 Agent Worker 调 LLM 生成并落库。

## 2. 可行性 · 稳定性 · 扩展性

| 维度 | 要点 |
| --- | --- |
| 可行性 | Worker：`get_product` + LLM → 结构化报告；Nest 落库后首页只读 high。 |
| 稳定性 | Worker/LLM 失败不阻塞概览；空态可点「重新诊断」；无 Key 时 client 可回退 mock。 |
| 扩展性 | `limit` / `refresh`；后续商品中心诊断复用同一 Worker 入口。 |

## 3. 数据与接口

| 类型 | 清单 |
| --- | --- |
| 表 | diagnosis_report, product |
| API | GET /api/v1/dashboard/diagnosis-highlights?limit=&refresh= |
| Tool / Worker | `/v1/diagnose`（analyze_product 场景数据 Tools） |

## 4. 任务拆分

### 4.1 后端（NestJS）

- 查询 high 摘要；空列表或 `refresh=true` 时调用 Agent 并落库

### 4.2 Agent Worker（如适用）

- 诊断编排：拉商品数据 + LLM JSON；mock 结构化回退

### 4.3 前端（React）

- 诊断卡片；「重新诊断」；跳转商品中心

### 4.4 测试

- 有报告跳过 LLM / 无报告触发 LLM / refresh 强制生成

## 5. 验收标准

1. 无高优报告时会调用 Agent Worker（mock LLM 亦可）
2. 点击可进入商品详情分析
3. 「重新诊断」可强制再生成

## 6. 依赖与风险

| 项 | 内容 |
| --- | --- |
| 依赖 | 商品数据查询；Agent Worker 已启动；平台同步有商品 |
| 风险与对策 | LLM 不稳 → mock 结构化诊断；超时/失败打日志并保留旧报告 |
| 预估工时 | 1–1.5 人日 |

## 7. 完成记录

- Done：验收通过（2026-08-10）；生产路径使用 `LLM_MODE=http` + DeepSeek
- 摘要：
  1. Agent `/v1/diagnose`：拉 `get_product` + LLM（http/mock）输出结构化诊断
  2. Nest `diagnosis-highlights`：空则自动生成；`refresh=true` 强制再生成并落库
  3. 首页「重新诊断」；跳转 `?productId=&reportId=`
  4. 单测覆盖有/无报告与 Agent 调用
