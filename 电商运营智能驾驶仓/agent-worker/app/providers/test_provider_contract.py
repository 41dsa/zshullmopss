"""T4-01 Provider 契约与 Dify/Coze 映射单测（无真实出站）。"""

from __future__ import annotations

import asyncio
import unittest
from unittest.mock import AsyncMock, patch

from app.providers import (
    SpecialistInvokeRequest,
    get_external_provider,
    is_provider_enabled,
    merge_provider_credentials,
    on_error_strategy,
)
from app.providers.coze import CozeProvider, _extract_answer
from app.providers.dify import DifyProvider, _extract_content


class ProviderContractTests(unittest.TestCase):
    def test_local_has_no_external_provider(self) -> None:
        self.assertIsNone(get_external_provider("local"))
        self.assertIsNone(get_external_provider(""))

    def test_dify_registered(self) -> None:
        dify = get_external_provider("dify")
        self.assertIsNotNone(dify)
        self.assertEqual(getattr(dify, "name", None), "dify")

    def test_coze_registered(self) -> None:
        coze = get_external_provider("coze")
        self.assertIsNotNone(coze)
        self.assertEqual(getattr(coze, "name", None), "coze")

    def test_policy_gates_and_merge(self) -> None:
        self.assertTrue(is_provider_enabled("local", None))
        self.assertFalse(is_provider_enabled("dify", None))
        self.assertTrue(
            is_provider_enabled("dify", {"difyEnabled": True, "cozeEnabled": False})
        )
        self.assertTrue(
            is_provider_enabled("coze", {"difyEnabled": False, "cozeEnabled": True})
        )
        self.assertEqual(on_error_strategy({"onError": "fallback_local"}), "fallback_local")
        merged = merge_provider_credentials(
            "dify",
            {"mode": "chat"},
            {"difyApiKey": "k1", "difyApiBase": "https://example.com/v1"},
        )
        self.assertEqual(merged.get("apiKey"), "k1")
        self.assertEqual(merged.get("apiBase"), "https://example.com/v1")
        coze_merged = merge_provider_credentials(
            "coze",
            {"botId": "b1"},
            {"cozeApiKey": "pat-1", "cozeApiBase": "https://api.coze.com"},
        )
        self.assertEqual(coze_merged.get("apiKey"), "pat-1")
        self.assertEqual(coze_merged.get("apiBase"), "https://api.coze.com")

    def test_extract_content(self) -> None:
        self.assertEqual(_extract_content({"answer": "hello"}), "hello")
        self.assertEqual(
            _extract_content({"data": {"outputs": {"text": "wf"}}}),
            "wf",
        )
        self.assertEqual(
            _extract_answer(
                [
                    {"type": "answer", "role": "assistant", "content": "Coze 建议"},
                ]
            ),
            "Coze 建议",
        )

    def test_dify_invoke_mocked_http(self) -> None:
        provider = DifyProvider()

        async def _run() -> None:
            with patch("app.providers.dify.httpx.AsyncClient") as client_cls:
                client = AsyncMock()
                response = AsyncMock()
                response.status_code = 200
                response.json = lambda: {
                    "answer": "Dify 建议复盘 GMV",
                    "message_id": "m1",
                }
                client.__aenter__.return_value = client
                client.post = AsyncMock(return_value=response)
                client_cls.return_value = client

                result = await provider.invoke(
                    SpecialistInvokeRequest(
                        agent_code="dify_ops",
                        label="Dify",
                        question="怎么优化销售",
                        provider="dify",
                        provider_config={
                            "apiKey": "app-xxx",
                            "apiBase": "https://api.dify.ai/v1",
                        },
                    )
                )
                self.assertIn("GMV", result.content)
                self.assertEqual(result.provider_meta.get("provider"), "dify")
                self.assertEqual(result.provider_meta.get("externalRunId"), "m1")

        asyncio.run(_run())

    def test_coze_invoke_mocked_http(self) -> None:
        provider = CozeProvider()

        async def _run() -> None:
            with patch("app.providers.coze.httpx.AsyncClient") as client_cls:
                client = AsyncMock()

                create_resp = AsyncMock()
                create_resp.status_code = 200
                create_resp.json = lambda: {
                    "code": 0,
                    "data": {
                        "id": "chat-1",
                        "conversation_id": "conv-1",
                        "status": "in_progress",
                    },
                }

                retrieve_resp = AsyncMock()
                retrieve_resp.status_code = 200
                retrieve_resp.json = lambda: {
                    "code": 0,
                    "data": {
                        "id": "chat-1",
                        "conversation_id": "conv-1",
                        "status": "completed",
                    },
                }

                messages_resp = AsyncMock()
                messages_resp.status_code = 200
                messages_resp.json = lambda: {
                    "code": 0,
                    "data": [
                        {
                            "type": "answer",
                            "role": "assistant",
                            "content": "Coze 建议优化主图",
                        }
                    ],
                }

                client.__aenter__.return_value = client
                client.request = AsyncMock(
                    side_effect=[create_resp, retrieve_resp, messages_resp]
                )
                client_cls.return_value = client

                result = await provider.invoke(
                    SpecialistInvokeRequest(
                        agent_code="coze_ops",
                        label="Coze",
                        question="怎么优化主图",
                        provider="coze",
                        provider_config={
                            "apiKey": "pat-xxx",
                            "apiBase": "https://api.coze.cn",
                            "botId": "bot-1",
                            "pollIntervalSeconds": 0.01,
                        },
                    )
                )
                self.assertIn("主图", result.content)
                self.assertEqual(result.provider_meta.get("provider"), "coze")
                self.assertEqual(result.provider_meta.get("externalRunId"), "chat-1")

        asyncio.run(_run())

    def test_dify_convention_envelope(self) -> None:
        from app.providers.dify import _convention_envelope

        req = SpecialistInvokeRequest(
            agent_code="dify_ops",
            label="Dify",
            question="提升转化",
            provider="dify",
            product_id=42,
        )
        envelope = _convention_envelope(req)
        self.assertEqual(envelope["query"], "提升转化")
        self.assertEqual(envelope["question"], "提升转化")
        self.assertEqual(envelope["input"], "提升转化")
        self.assertEqual(envelope["user_query"], "提升转化")
        self.assertEqual(envelope["product_id"], "42")
        self.assertEqual(envelope["agent_code"], "dify_ops")

    def test_mock_provider_zero_outbound(self) -> None:
        from app.providers.mock import MockExternalProvider

        async def _run() -> None:
            result = await MockExternalProvider("dify").invoke(
                SpecialistInvokeRequest(
                    agent_code="x",
                    label="X",
                    question="ping",
                    provider="dify",
                )
            )
            self.assertIn("mock", result.content.lower())
            self.assertTrue(result.provider_meta.get("mock"))

        asyncio.run(_run())

    def test_probe_force_mock(self) -> None:
        from app.providers import probe_external_provider

        async def _run() -> None:
            result = await probe_external_provider(
                provider="dify",
                agent_code="dify_ops",
                label="Dify",
                provider_config={},
                force_mock=True,
            )
            self.assertTrue(result.get("ok"))
            self.assertTrue(result.get("providerMeta", {}).get("mock"))
            self.assertIn("mode=chat", result.get("target", {}).get("summary", ""))

        asyncio.run(_run())


if __name__ == "__main__":
    unittest.main()
