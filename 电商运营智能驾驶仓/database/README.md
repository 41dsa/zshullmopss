# 数据库初始化说明

## 一键启动

```bash
cd 电商运营智能驾驶仓
docker compose up -d
```

首次创建数据卷时自动执行：

1. `schema.sql` — 24 张表
2. `seed.sql` — 角色、演示用户、指标口径、AI 配置种子

## 连接信息

| 项 | 值 |
| --- | --- |
| Host | `localhost` |
| Port | `5432` |
| Database | `cockpit` |
| User / Password | `cockpit` / `cockpit` |
| Redis | `localhost:6379` |

## 演示账号

密码均为 `Passw0rd!`（bcrypt 存储）。

| 用户名 | 角色 |
| --- | --- |
| admin | 管理员 |
| liujie | 运营主管 + 运营人员 |
| operator1 | 运营人员 |
| boss1 | 老板 |

## 重建（清空数据）

```bash
docker compose down -v
docker compose up -d
```

`-v` 会删除 Postgres/Redis 数据卷，下次启动重新跑 init 脚本。

## 验收自检 SQL

```bash
docker exec -i cockpit-postgres psql -U cockpit -d cockpit -c "\dt"
docker exec -i cockpit-postgres psql -U cockpit -d cockpit -c "SELECT role_code FROM sys_role ORDER BY id;"
docker exec -i cockpit-postgres psql -U cockpit -d cockpit -c "SELECT username FROM sys_user ORDER BY id;"
```
