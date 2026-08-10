# Agent Worker（FastAPI）

内部 AI 编排服务：诊断 / 助手 / 内容生成。MVP **无平台写操作 Tool**。

## 本机需要准备（请先安装）

| 依赖 | 是否手装 | 说明 |
| --- | --- | --- |
| **Python 3.11+**（推荐 3.12；本机可用 3.14） | **需要手装一次** | 官方安装包或 Homebrew；生产容器镜像内自带。依赖版本需含对应 Python 的预编译 wheel（见 `requirements.txt`） |
| pip / venv | 随 Python | 用虚拟环境隔离依赖 |
| NestJS API（可选联调） | 否 | 后续 Tool 回调查询时需要 |

### macOS 安装 Python 3.11+

```bash
# 方式 A：官网安装包
# https://www.python.org/downloads/

# 方式 B：Homebrew
brew install python@3.12

python3 --version   # 期望 3.11+
```

## 启动

```bash
cd 电商运营智能驾驶仓/agent-worker
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # 若尚无 .env
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

## 验收命令

```bash
# 健康检查（无需 Token）
curl -s http://127.0.0.1:8000/health

# 无 Token 应 401
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8000/v1/assistant \
  -H "Content-Type: application/json" \
  -d '{"sceneCode":"analyze_sales","payload":{}}'

# 带内部 Token 应 200
curl -s -X POST http://127.0.0.1:8000/v1/assistant \
  -H "Content-Type: application/json" \
  -H "x-internal-token: dev-internal-token-change-me" \
  -d '{"sceneCode":"analyze_sales","payload":{"question":"why sales down"}}'
```

## 生产注意

- 仅内网暴露；鉴权头 `x-internal-token` 与 Nest 配置一致并轮换
- `LLM_MODE=http` 时配置真实 `LLM_BASE_URL` / `LLM_API_KEY`
- 也可在系统设置「AI 配置」写入 `ai_config`；Worker 每次调用前拉取 Nest `GET /settings/ai-config/runtime`（约 30 秒缓存），失败则回退 `.env`
- 禁止注册改商品/调价/投广告类 Tool（见 `app/tools/registry.py`）
