# Backend（NestJS）

## 本机需要准备

| 依赖 | 用途 | 是否手装 | 说明 |
| --- | --- | --- | --- |
| Node.js 20+ | 运行 NestJS | **需要手装一次** | 推荐 [nvm](https://github.com/nvm-sh/nvm) 或官网安装包 |
| Docker | Postgres / Redis | **需要手装一次** | Docker Desktop；库与缓存不手装 Redis/Postgres |
| npm | 包管理 | 随 Node 自带 | — |

### Node.js 安装（macOS 示例）

```bash
# 方式 A：官方安装包
# https://nodejs.org/ 下载 LTS

# 方式 B：nvm
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
nvm install 20
nvm use 20
node -v   # 期望 v20+
```

## 启动

```bash
# 1) 基础设施（仓库根目录）
cd 电商运营智能驾驶仓
docker compose up -d

# 2) 后端
cd backend
cp .env.example .env   # 若尚无 .env
npm install
npm run start:dev
```

服务地址：`http://localhost:3000/api/v1`

健康检查：`GET /api/v1/health`

### 登录鉴权

```bash
# 登录
curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"Passw0rd!"}'

# 当前用户（替换 TOKEN）
curl -s http://localhost:3000/api/v1/auth/me \
  -H "Authorization: Bearer TOKEN"
```

演示账号见仓库根 README（密码均为 `Passw0rd!`）。

### 成员与角色

```bash
# 列表（ops_lead / admin）
curl -s "http://localhost:3000/api/v1/users?page=1&pageSize=20" \
  -H "Authorization: Bearer TOKEN"

# 分配角色（仅 admin）
curl -s -X PUT http://localhost:3000/api/v1/users/3/roles \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"roleCodes":["operator"]}'
```

### 平台连接

```bash
# 查询（admin；不含明文凭证）
curl -s http://localhost:3000/api/v1/platform/connection \
  -H "Authorization: Bearer TOKEN"

# 保存/更新（凭证服务端加密）
curl -s -X PUT http://localhost:3000/api/v1/platform/connection \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"platformCode":"douyin","storeName":"旗舰店","authCredential":"...","syncEnabled":true}'
```

## 生产注意

- `TypeORM synchronize=false`，迁移/建表走 `database/schema.sql`
- DB/Redis 使用托管或 K8s 服务，通过环境变量注入，勿提交 `.env`
- `JWT_SECRET` / `CREDENTIALS_KEY` / `AGENT_WORKER_TOKEN` 生产必须轮换为高强度随机值
