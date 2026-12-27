from __future__ import annotations

import asyncio
import threading
import time
from typing import Any

from google import genai
from google.genai import types

_request_spacing_lock = threading.Lock()
_next_model_request_at = 0.0


def _wait_for_model_slot(min_interval_seconds: float) -> None:
    global _next_model_request_at
    with _request_spacing_lock:
        wait_seconds = _next_model_request_at - time.monotonic()
        if wait_seconds > 0:
            time.sleep(wait_seconds)
        _next_model_request_at = time.monotonic() + min_interval_seconds


class GeminiService:
    def __init__(
        self,
        api_key: str,
        model: str,
        *,
        timeout_seconds: float = 30,
        request_spacing_seconds: float = 6,
    ):
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.request_spacing_seconds = request_spacing_seconds
        self.usage_metadata = {
            "prompt_token_count": 0,
            "candidates_token_count": 0,
            "total_token_count": 0,
        }
        self.client = genai.Client(api_key=api_key) if api_key else None

    def _record_usage(self, metadata: Any) -> None:
        if metadata is None:
            return
        prompt_tokens = int(getattr(metadata, "prompt_token_count", 0) or 0)
        candidate_tokens = int(getattr(metadata, "candidates_token_count", 0) or 0)
        total_tokens = int(
            getattr(metadata, "total_token_count", prompt_tokens + candidate_tokens)
            or prompt_tokens + candidate_tokens
        )
        self.usage_metadata["prompt_token_count"] += prompt_tokens
        self.usage_metadata["candidates_token_count"] += candidate_tokens
        self.usage_metadata["total_token_count"] += total_tokens

    def usage_snapshot(self) -> dict[str, int | str]:
        return {
            **self.usage_metadata,
            "model": self.model,
        }

    async def generate(
        self,
        *,
        system_instruction: str,
        contents: list[dict[str, Any]],
        declarations: list[types.FunctionDeclaration],
    ):
        if self.client is None:
            raise RuntimeError("GEMINI_API_KEY is not configured")
        tools = types.Tool(functionDeclarations=declarations) if declarations else None
        config = types.GenerateContentConfig(
            systemInstruction=system_instruction,
            temperature=0.2,
            tools=[tools] if tools is not None else None,
        )

        def call_model():
            _wait_for_model_slot(self.request_spacing_seconds)
            response = self.client.models.generate_content(
                model=self.model,
                contents=contents,
                config=config,
            )
            self._record_usage(getattr(response, "usage_metadata", None))
            return response

        return await asyncio.wait_for(
            asyncio.to_thread(call_model),
            timeout=self.timeout_seconds,
        )

    async def generate_stream(
        self,
        *,
        system_instruction: str,
        contents: list[dict[str, Any]],
        declarations: list[types.FunctionDeclaration],
    ):
        if self.client is None:
            raise RuntimeError("GEMINI_API_KEY is not configured")
        tools = types.Tool(functionDeclarations=declarations) if declarations else None
        config = types.GenerateContentConfig(
            systemInstruction=system_instruction,
            temperature=0.2,
            tools=[tools] if tools is not None else None,
        )
        await asyncio.wait_for(
            asyncio.to_thread(
                _wait_for_model_slot,
                self.request_spacing_seconds,
            ),
            timeout=self.timeout_seconds,
        )
        stream = await asyncio.wait_for(
            self.client.aio.models.generate_content_stream(
                model=self.model,
                contents=contents,
                config=config,
            ),
            timeout=self.timeout_seconds,
        )

        async def iterator():
            latest_usage = None
            try:
                async for chunk in stream:
                    chunk_usage = getattr(chunk, "usage_metadata", None)
                    if chunk_usage is not None:
                        latest_usage = chunk_usage
                    yield chunk
            finally:
                self._record_usage(latest_usage)

        return iterator()
