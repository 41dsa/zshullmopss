"""多 Agent 自由协作：Planner → 专家 Agent 消息 → 冲突消解。

不含平台写 Tool；仅使用读/分析类白名单 Tool。
"""

from __future__ import annotations

import json
from typing import Any

from app.config import Settings
from app.llm.client import LlmClient
from app.orchestrator import Orchestrator
from app.providers import (
    ExternalProviderDisabledError,
    SpecialistInvokeRequest,
    get_external_provider,
    is_provider_enabled,
    merge_provider_credentials,
    on_error_strategy,
)
from app.tools import nest_client
from app.tools.registry import assert_tool_allowed

# 可插拔专家注册表（本地回退；市场启用集优先）
SPECIALIST_REGISTRY: dict[str, dict[str, Any]] = {
    "sales_analyst": {
        "label": "销售分析 Agent",
        "tools": ["get_sales", "get_orders", "get_traffic"],
        "keywords": ("销售", "gmv", "成交", "订单", "日报", "流量", "转化"),
    },
    "product_analyst": {
        "label": "商品分析 Agent",
        "tools": ["get_product", "get_sales", "get_traffic"],
        "keywords": ("商品", "sku", "诊断", "优化", "竞品", "转化", "主图"),
    },
    "content_advisor": {
        "label": "内容建议 Agent",
        "tools": ["get_product"],
        "keywords": ("标题", "文案", "内容", "卖点", "脚本", "详情"),
    },
}


def build_registry_from_market(
    allowed_agents: list[dict[str, Any]] | None,
) -> dict[str, dict[str, Any]]:
    """将 Nest Agent 市场启用目录转为协作注册表。"""
    if not allowed_agents:
        return {}
    registry: dict[str, dict[str, Any]] = {}
    for item in allowed_agents:
        if not isinstance(item, dict):
            continue
        code = str(item.get("agentCode") or item.get("agent_code") or "").strip()
        if not code:
            continue
        tools = item.get("tools") or SPECIALIST_REGISTRY.get(code, {}).get("tools") or []
        keywords = (
            item.get("keywords")
            or SPECIALIST_REGISTRY.get(code, {}).get("keywords")
            or ()
        )
        registry[code] = {
            "label": str(item.get("name") or SPECIALIST_REGISTRY.get(code, {}).get("label") or code),
            "tools": list(tools),
            "keywords": tuple(keywords),
            "provider": str(item.get("provider") or "local").strip().lower() or "local",
            "providerConfig": item.get("providerConfig") or item.get("provider_config") or {},
            "credentialRef": item.get("credentialRef") or item.get("credential_ref"),
        }
    return registry


async def run_collaboration(
    settings: Settings,
    llm: LlmClient,
    orchestrator: Orchestrator,
    payload: dict[str, Any],
    *,
    max_rounds: int = 4,
) -> dict[str, Any]:
    question = str(payload.get("question") or payload.get("content") or "").strip()
    if not question:
        return {"status": "error", "message": "question required"}

    product_id = payload.get("productId") or payload.get("product_id")
    product_id_int = int(product_id) if product_id is not None else None
    max_rounds = max(2, min(8, int(max_rounds or 4)))

    allowed_raw = payload.get("allowedAgents") or payload.get("allowed_agents")
    allowed_agents = allowed_raw if isinstance(allowed_raw, list) else None
    external_policy_raw = payload.get("externalWorkflow") or payload.get("external_workflow")
    external_policy = external_policy_raw if isinstance(external_policy_raw, dict) else {}
    registry = (
        build_registry_from_market(allowed_agents)
        if allowed_agents is not None
        else {
            code: {**meta, "provider": "local"}
            for code, meta in SPECIALIST_REGISTRY.items()
        }
    )
    # 波次 E：协作仅本地专家；外部走场景入口直聊
    for code, meta in list(registry.items()):
        if "provider" not in meta:
            meta["provider"] = "local"
        provider = str(meta.get("provider") or "local").strip().lower() or "local"
        if provider != "local":
            del registry[code]
            continue
        if not is_provider_enabled(provider, external_policy):
            del registry[code]
    if allowed_agents is not None and not registry:
        return {
            "status": "error",
            "message": "no enabled agents in market catalog",
            "mode": "collaborate",
        }

    messages: list[dict[str, Any]] = []
    round_no = 0

    # Round 0: Planner 动态规划（受市场启用集约束）
    planned_agents = orchestrator.plan_collaboration_agents(
        question,
        allowed_agents=allowed_agents if allowed_agents is not None else None,
    )
    # 仅保留注册表内代码
    planned_agents = [code for code in planned_agents if code in registry]
    if not planned_agents:
        planned_agents = list(registry.keys())[:2]
    planned_agents = planned_agents[: max(1, min(3, max_rounds - 1))]

    plan = {
        "planner": "planner",
        "agents": planned_agents,
        "labels": [registry.get(code, {}).get("label", code) for code in planned_agents],
        "maxRounds": max_rounds,
        "marketFiltered": allowed_agents is not None,
    }
    messages.append(
        {
            "roundNo": round_no,
            "agentCode": "planner",
            "role": "planner",
            "content": (
                f"已规划协作：调用 {len(planned_agents)} 个专家 — "
                + "、".join(plan["labels"])
            ),
            "payload": {"plan": plan},
        }
    )

    agent_outputs: list[dict[str, Any]] = []

    for code in planned_agents:
        round_no += 1
        if round_no >= max_rounds:
            break
        spec = registry.get(code)
        if not spec:
            continue
        provider = str(spec.get("provider") or "local").strip().lower() or "local"
        label = str(spec["label"])

        if provider != "local":
            output = await _run_external_or_fallback(
                settings=settings,
                llm=llm,
                question=question,
                code=code,
                spec=spec,
                provider=provider,
                product_id_int=product_id_int,
                external_policy=external_policy,
                registry=registry,
            )
            if output is None:
                continue
            agent_outputs.append(output)
            messages.append(
                {
                    "roundNo": round_no,
                    "agentCode": code,
                    "role": "agent",
                    "content": str(output.get("content") or ""),
                    "payload": {
                        "priorityAction": output.get("priorityAction"),
                        "suggestions": output.get("suggestions"),
                        "evidence": output.get("evidence"),
                        "provider": provider,
                        "providerMeta": output.get("providerMeta"),
                    },
                }
            )
            continue

        tools = list(spec["tools"])
        for name in tools:
            assert_tool_allowed(name)

        tool_results = await _execute_tools(settings, tools, product_id_int)
        output = await _specialist_reply(
            llm, code, label, question, tool_results
        )
        agent_outputs.append(output)
        messages.append(
            {
                "roundNo": round_no,
                "agentCode": code,
                "role": "agent",
                "content": str(output.get("content") or ""),
                "payload": {
                    "priorityAction": output.get("priorityAction"),
                    "suggestions": output.get("suggestions"),
                    "evidence": output.get("evidence"),
                    "toolResults": _compact_tools(tool_results),
                    "provider": "local",
                },
            }
        )

    # 最后一轮：冲突消解 / 共识
    round_no += 1
    consensus = _resolve_conflicts(agent_outputs)
    messages.append(
        {
            "roundNo": round_no,
            "agentCode": "resolver",
            "role": "resolver",
            "content": str(consensus.get("summary") or ""),
            "payload": consensus,
        }
    )

    structured = {
        "mainReasons": consensus.get("mainReasons") or [],
        "gmvImpact": consensus.get("gmvImpact") or "见协作证据",
        "attribution": consensus.get("summary") or "",
        "suggestions": consensus.get("suggestions") or [],
        "evidence": consensus.get("evidence") or [],
        "canCreateTask": True,
    }

    return {
        "status": "ok",
        "mode": "collaborate",
        "plan": plan,
        "messages": messages,
        "consensus": consensus,
        "content": consensus.get("summary") or "协作完成",
        "structuredResult": structured,
        "structureStatus": "ok" if structured.get("evidence") else "degraded",
        "message": "multi-agent collaboration completed",
    }


async def _run_external_or_fallback(
    *,
    settings: Settings,
    llm: LlmClient,
    question: str,
    code: str,
    spec: dict[str, Any],
    provider: str,
    product_id_int: int | None,
    external_policy: dict[str, Any],
    registry: dict[str, dict[str, Any]],
) -> dict[str, Any] | None:
    """波次 A：stub 零出站；按 on_error 跳过 / 回退本地 / 失败。"""
    strategy = on_error_strategy(external_policy)
    adapter = get_external_provider(provider)
    if adapter is None:
        return None
    if not is_provider_enabled(provider, external_policy):
        if strategy == "fail_run":
            raise ExternalProviderDisabledError(f"provider {provider} disabled")
        if strategy == "fallback_local":
            return await _fallback_local_specialist(
                settings, llm, question, code, product_id_int, registry
            )
        return None

    try:
        merged_cfg = merge_provider_credentials(
            provider, dict(spec.get("providerConfig") or {}), external_policy
        )
        result = await adapter.invoke(
            SpecialistInvokeRequest(
                agent_code=code,
                label=str(spec.get("label") or code),
                question=question,
                provider=provider,
                provider_config=merged_cfg,
                credential_ref=(
                    str(spec["credentialRef"])
                    if spec.get("credentialRef") is not None
                    else None
                ),
                product_id=product_id_int,
            )
        )
        return {
            "agentCode": code,
            "content": result.content,
            "priorityAction": result.priority_action,
            "suggestions": result.suggestions,
            "evidence": result.evidence,
            "providerMeta": {
                **(result.provider_meta or {}),
                "provider": provider,
            },
        }
    except ExternalProviderDisabledError:
        if strategy == "fail_run":
            raise
        if strategy == "fallback_local":
            return await _fallback_local_specialist(
                settings, llm, question, code, product_id_int, registry
            )
        return None


async def _fallback_local_specialist(
    settings: Settings,
    llm: LlmClient,
    question: str,
    code: str,
    product_id_int: int | None,
    registry: dict[str, dict[str, Any]],
) -> dict[str, Any] | None:
    local = SPECIALIST_REGISTRY.get(code) or registry.get(code)
    if not local:
        # 回退到销售分析作为通用本地兜底
        local = SPECIALIST_REGISTRY.get("sales_analyst")
        code = "sales_analyst"
    if not local:
        return None
    tools = list(local.get("tools") or [])
    for name in tools:
        assert_tool_allowed(name)
    tool_results = await _execute_tools(settings, tools, product_id_int)
    output = await _specialist_reply(
        llm, code, str(local.get("label") or code), question, tool_results
    )
    output["providerMeta"] = {"provider": "local", "via": "fallback_local"}
    return output


async def _specialist_reply(
    llm: LlmClient,
    agent_code: str,
    label: str,
    question: str,
    tool_results: dict[str, Any],
) -> dict[str, Any]:
    system = (
        f"你是电商运营协作中的「{label}」。只输出 JSON："
        '{"content":"中文简短结论","priorityAction":"一条优先动作",'
        '"suggestions":[".."],"evidence":[{"metricName":"..","value":".."}]}'
    )
    prompt = (
        f"agent={agent_code}\nquestion={question}\n"
        f"toolResults={json.dumps(_compact_tools(tool_results), ensure_ascii=False)}"
    )
    llm_result = await llm.complete(prompt, system=system)
    mode = str(llm_result.get("mode") or "mock")
    raw = str(llm_result.get("content") or "")

    if mode == "mock" or raw.startswith("[MOCK LLM]"):
        return _mock_specialist(agent_code, label, question, tool_results)

    try:
        data = json.loads(raw) if raw.strip().startswith("{") else None
    except json.JSONDecodeError:
        data = None
    if not isinstance(data, dict):
        return _mock_specialist(agent_code, label, question, tool_results)

    return {
        "agentCode": agent_code,
        "label": label,
        "content": str(data.get("content") or f"{label}已完成分析"),
        "priorityAction": str(data.get("priorityAction") or "继续观察核心指标"),
        "suggestions": list(data.get("suggestions") or [])[:5],
        "evidence": list(data.get("evidence") or [])[:5],
    }


def _mock_specialist(
    agent_code: str,
    label: str,
    question: str,
    tool_results: dict[str, Any],
) -> dict[str, Any]:
    sales = tool_results.get("get_sales") or {}
    sales_data = sales.get("data") if isinstance(sales, dict) else None
    sales_list = (sales_data or {}).get("list") if isinstance(sales_data, dict) else []
    gmv_total = sum(
        float(r.get("gmvCent") or 0) for r in sales_list if isinstance(r, dict)
    )

    if agent_code == "sales_analyst":
        priority = "复盘近 7 日 GMV 波动日的流量与转化"
        content = (
            f"销售侧：近 7 日 GMV 约 ¥{gmv_total / 100:,.0f}。"
            f"针对「{question[:40]}」建议优先看成交与订单波动。"
        )
        evidence = [
            {
                "metricName": "成交额（GMV）",
                "value": str(int(gmv_total)),
                "comparePeriod": "7d",
                "changeDesc": "区间合计",
            }
        ]
        suggestions = ["核对促销日历与波动日对齐", "拆渠道看流量质量"]
    elif agent_code == "product_analyst":
        priority = "对贡献最大的 SKU 做诊断与优化"
        product = tool_results.get("get_product") or {}
        pdata = product.get("data") if isinstance(product, dict) else None
        name = (
            (pdata or {}).get("productName")
            if isinstance(pdata, dict)
            else "重点商品"
        )
        content = f"商品侧：围绕「{name}」检查转化与竞品差距，优先诊断主推 SKU。"
        evidence = [
            {
                "metricName": "分析商品",
                "value": str(name),
                "comparePeriod": "current",
                "changeDesc": "当前焦点",
            }
        ]
        suggestions = ["检查主图与标题转化", "对比竞品价格带"]
    else:
        priority = "先改标题与卖点再测流量"
        content = "内容侧：建议先产出可 A/B 的标题候选，再联动详情卖点。"
        evidence = [
            {
                "metricName": "内容动作",
                "value": "标题优化",
                "comparePeriod": "next",
                "changeDesc": "建议优先",
            }
        ]
        suggestions = ["生成 3 条标题候选", "补充核心卖点短句"]

    if not evidence:
        evidence = [
            {
                "metricName": "协作输入",
                "value": "1",
                "comparePeriod": "now",
                "changeDesc": "已参与协作",
            }
        ]

    return {
        "agentCode": agent_code,
        "label": label,
        "content": content,
        "priorityAction": priority,
        "suggestions": suggestions,
        "evidence": evidence,
    }


def _resolve_conflicts(outputs: list[dict[str, Any]]) -> dict[str, Any]:
    if not outputs:
        return {
            "conflict": False,
            "summary": "无专家产出，无法形成共识。",
            "mainReasons": ["协作轮次未产生专家结论"],
            "suggestions": ["补充问题细节或指定商品后重试"],
            "evidence": [
                {
                    "metricName": "专家产出数",
                    "value": "0",
                    "comparePeriod": "run",
                    "changeDesc": "空",
                }
            ],
            "chosenAction": None,
            "discardedActions": [],
        }

    actions = [
        str(item.get("priorityAction") or "").strip()
        for item in outputs
        if str(item.get("priorityAction") or "").strip()
    ]
    unique_actions = list(dict.fromkeys(actions))
    conflict = len(unique_actions) > 1

    # 消解规则：销售 > 商品 > 内容（经营闭环优先）
    priority_order = ["sales_analyst", "product_analyst", "content_advisor"]
    ranked = sorted(
        outputs,
        key=lambda item: priority_order.index(item.get("agentCode"))
        if item.get("agentCode") in priority_order
        else 99,
    )
    winner = ranked[0]
    chosen = str(winner.get("priorityAction") or unique_actions[0])
    discarded = [a for a in unique_actions if a != chosen]

    suggestions: list[str] = []
    evidence: list[Any] = []
    reasons: list[str] = []
    for item in outputs:
        suggestions.extend(list(item.get("suggestions") or [])[:2])
        evidence.extend(list(item.get("evidence") or [])[:2])
        reasons.append(f"{item.get('label') or item.get('agentCode')}：{item.get('content')}")

    # 去重 suggestions
    suggestions = list(dict.fromkeys(suggestions))[:6]
    if not evidence:
        evidence = [
            {
                "metricName": "协作专家数",
                "value": str(len(outputs)),
                "comparePeriod": "run",
                "changeDesc": "已消解",
            }
        ]

    if conflict:
        summary = (
            f"检测到 {len(unique_actions)} 条优先动作冲突；"
            f"按经营优先级采纳「{chosen}」。"
            + (f"暂缓：{'；'.join(discarded)}。" if discarded else "")
        )
    else:
        summary = f"专家意见一致，共识优先动作：{chosen}。"

    return {
        "conflict": conflict,
        "summary": summary,
        "mainReasons": reasons[:4] or ["多 Agent 协作完成"],
        "gmvImpact": "见各专家证据",
        "suggestions": suggestions or [chosen],
        "evidence": evidence[:6],
        "chosenAction": chosen,
        "discardedActions": discarded,
        "winnerAgent": winner.get("agentCode"),
    }


async def _execute_tools(
    settings: Settings,
    planned: list[str],
    product_id_int: int | None,
) -> dict[str, Any]:
    results: dict[str, Any] = {}
    for name in planned:
        try:
            if name == "get_sales":
                results[name] = {
                    "status": "ok",
                    "data": await nest_client.fetch_sales(
                        settings, product_id=product_id_int
                    ),
                }
            elif name == "get_orders":
                results[name] = {
                    "status": "ok",
                    "data": await nest_client.fetch_orders(settings),
                }
            elif name == "get_traffic":
                results[name] = {
                    "status": "ok",
                    "data": await nest_client.fetch_traffic(
                        settings, product_id=product_id_int
                    ),
                }
            elif name == "get_product":
                if product_id_int is None:
                    results[name] = {"status": "skipped", "reason": "productId missing"}
                else:
                    results[name] = {
                        "status": "ok",
                        "data": await nest_client.fetch_product(settings, product_id_int),
                    }
            else:
                results[name] = {"status": "skipped", "reason": "tool not wired yet"}
        except Exception as exc:  # noqa: BLE001
            results[name] = {"status": "error", "message": str(exc)}
    return results


def _compact_tools(tool_results: dict[str, Any]) -> dict[str, Any]:
    compact: dict[str, Any] = {}
    for name, result in tool_results.items():
        if not isinstance(result, dict):
            compact[name] = result
            continue
        if result.get("status") != "ok":
            compact[name] = result
            continue
        data = result.get("data")
        if isinstance(data, dict) and "list" in data:
            rows = data.get("list") or []
            compact[name] = {
                "status": "ok",
                "rowCount": len(rows),
                "sample": rows[:3],
            }
        else:
            compact[name] = {"status": "ok", "data": data}
    return compact
