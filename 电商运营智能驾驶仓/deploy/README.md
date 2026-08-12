# 公网部署模板（deploy）

配合 [`系统开发计划/上线todo/公网域名与访问准备.md`](../系统开发计划/上线todo/公网域名与访问准备.md) 使用。

## 最小步骤

### 1. 基础设施

```bash
cd 电商运营智能驾驶仓
docker compose up -d
```

### 2. 后端 / Worker（生产环境变量）

```bash
cp deploy/env.production.example backend/.env.production
# 编辑：域名、密钥、DB；再导出或复制为 backend/.env

cp deploy/env.production.example agent-worker/.env.production
# Worker 只需其中 INTERNAL / NEST / LLM 相关段
```

启动 Nest、Worker（示例）：

```bash
# Nest
cd backend && NODE_ENV=production npm run start:prod

# Worker（仅监听内网或本机）
cd agent-worker && uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 3. 前端构建

```bash
cd frontend
cp .env.production.example .env.production
npm ci
npm run build
# 产物：frontend/dist
```

### 4. 网关

**Caddy（推荐，自动 HTTPS）**

```bash
# 将 Caddyfile.example 中的域名改成你的，root 指到 frontend/dist
caddy run --config deploy/Caddyfile.example
```

**Nginx**

```bash
# 复制 nginx/default.conf.example，改 server_name 与 root 路径后
# include 到站点配置并 reload
```

### 5. DNS

把域名 A 记录指到服务器公网 IP，等待生效后访问 `https://你的域名`。

## 安全提醒

- 不要把 Postgres `5432`、Redis `6379`、Worker `8000` 映射到公网安全组  
- `CORS_ORIGIN` 填正式前端域名  
- 演示账号密码上线前必须更换  
