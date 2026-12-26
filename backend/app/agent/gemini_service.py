from __future__ import annotations

import asyncio
from typing import Any

from google import genai
from google.genai import types


class GeminiService:
    def __init__(
        self,
        api_key: str,
        model: str,
        *,
        timeout_seconds: float = 30,
    ):
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.client = genai.Client(api_key=api_key) if api_key else None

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
        return await asyncio.wait_for(
            asyncio.to_thread(
                self.client.models.generate_content,
                model=self.model,
                contents=contents,
                config=config,
            ),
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

        async def iterator():
            try:
                stream = await self.client.aio.models.generate_content_stream(
                    model=self.model,
                    contents=contents,
                    config=config,
                )
                async for chunk in stream:
                    yield chunk
            except asyncio.TimeoutError:
                raise

        return iterator()
