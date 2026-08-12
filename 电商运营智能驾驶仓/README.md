# 电商运营智能驾驶舱 V1.0

基于已确认的《概要设计》《详细设计》实现的 MVP 系统。

## 项目目录结构

```text
电商运营智能驾驶仓/
├── PRD-电商运营智能驾驶舱-V1.md
├── 概要设计-电商运营智能驾驶舱-V1.md
├── 详细设计-电商运营智能驾驶舱-V1.md
├── README.md
├── docker-compose.yml                 # PostgreSQL + Redis
├── database/
│   ├── schema.sql                     # 24 张表（对齐详细设计）
│   └── seed.sql                       # 角色/指标预置
├── backend/                           # NestJS 业务 API（M1–M9）
│   ├── package.json
│   ├── .env.example
│   └── src/
│       ├── main.ts
│       ├── app.module.ts
│       ├── common/                    # 响应包络、RBAC、加密
│       ├── entities/                  # 与表一一对应的实体
│       ├── auth/                      # M1 登录鉴权
│       ├── users/                     # M1 成员与角色
│       ├── platform/                  # M2 平台连接与同步
│       ├── data/                      # M3 数据中心
│       ├── dashboard/                 # M4 首页工作台
│       ├── assistant/                 # M5 AI 运营助手
│       ├── product/                   # M6 商品与诊断
│       ├── content/                   # M7 内容中心
│       ├── task/                      # M8 任务中心
│       ├── settings/                  # M9 AI 配置与审计
│       ├── redis/
│       └── seed/
├── agent-worker/                      # FastAPI Agent Worker
│   ├── main.py
│   └── requirements.txt
└── frontend/                          # React 工作台（中文 UI）
    └── src/
```

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 19 + TypeScript + Vite + Tailwind |
| 后端 | NestJS + TypeORM + PostgreSQL + Redis + JWT |
| AI Worker | FastAPI（诊断 / 助手 / 内容生成） |

## 环境要求

- Node.js 20+
- Python 3.11+
- Docker / Docker Compose（用于 Postgres、Redis）

## 环境配置

> **公网给他人访问：** 见 [`系统开发计划/上线todo/公网域名与访问准备.md`](./系统开发计划/上线todo/公网域名与访问准备.md) 与仓库 [`deploy/`](./deploy/)。

### 1. 启动基础设施

```bash
cd 电商运营智能驾驶仓
docker compose up -d
```

首次启动会自动执行 `database/schema.sql` 与 `database/seed.sql`。

### 2. 后端

```bash
cd backend
cp .env.example .env   # 已提供可用默认值
npm install
npm run start:dev
```

默认：`http://localhost:3000`

演示账号（密码均为 `Passw0rd!`）：

| 用户名 | 角色 |
| --- | --- |
| admin | 管理员 |
| liujie | 运营主管 + 运营人员 |
| operator1 | 运营人员 |
| boss1 | 老板 |

### 3. Agent Worker

```bash
cd agent-worker
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. 前端

```bash
cd frontend
npm install
# 可选：echo 'VITE_API_BASE=http://localhost:3000' > .env
npm run dev
```

## 首次联调建议

1. 使用 `admin` 登录：`POST /api/v1/auth/login`
2. 配置平台：`PUT /api/v1/platform/connection`
3. 触发同步：`POST /api/v1/platform/sync`（MVP 写入模拟经营数据，**无平台写操作**）
4. 查看首页：`GET /api/v1/dashboard/overview`
5. 商品诊断：`POST /api/v1/products/{id}/diagnoses`
6. 助手提问：`POST /api/v1/assistant/sessions` → messages
7. 创建/审批任务：任务中心相关接口

## 单元测试

```bash
cd backend
npm test
```

覆盖：统一响应、凭证加解密、任务进度计算等。

## 模块与设计对齐

| 模块 | 路径 | 说明 |
| --- | --- | --- |
| M1 | auth / users | 登录、RBAC 四角色 |
| M2 | platform | 单平台连接、同步任务 |
| M3 | data | get_sales/orders/traffic/product |
| M4 | dashboard | 概览 / 高优诊断 / 今日任务 |
| M5 | assistant | 五场景 + 结构化结论 + 转任务 |
| M6 | product | 列表详情、诊断、方案、纠偏 |
| M7 | content | 标题/卖点/脚本/详情生成 |
| M8 | task | 任务状态机、步骤、审批、站内提醒 |
| M9 | settings | AI 配置、审计日志 |

## 约束声明

- 表结构、接口路径与详细设计保持一致，未扩展自动改商品/调价/投广告等 Out of Scope 能力。
- AI 建议默认不自动执行，需人工确认后创建任务。
