from __future__ import annotations

import time
import uuid
from typing import Any

from fastapi import APIRouter, Depends, Request

from ..auth import ApiKeyPrincipal, require_scope
from ..models import ChatCompletionRequest, ChatCompletionResponse, Usage
from ..providers.base import UsageData
from .common import resolve_model

router = APIRouter()


def _to_usage(value: UsageData) -> Usage:
    return Usage(
        prompt_tokens=value.prompt_tokens,
        completion_tokens=value.completion_tokens,
        total_tokens=value.total_tokens,
    )


@router.post("/v1/chat/completions", response_model=ChatCompletionResponse)
async def chat_completions(
    payload: ChatCompletionRequest,
    request: Request,
    principal: ApiKeyPrincipal = Depends(require_scope("vision")),
) -> ChatCompletionResponse:
    model = resolve_model(request, principal, payload.model, "vision")
    messages = [message.model_dump(exclude_none=True) for message in payload.messages]

    extra: dict[str, Any] = dict(payload.model_extra or {})
    for key in ("model", "messages", "stream"):
        extra.pop(key, None)

    result = await request.app.state.provider.chat(
        model=model,
        messages=messages,
        temperature=payload.temperature,
        max_tokens=payload.max_tokens,
        user=payload.user,
        extra=extra,
    )

    request.state.usage = {
        "total_tokens": result.usage.total_tokens,
        "prompt_tokens": result.usage.prompt_tokens,
        "completion_tokens": result.usage.completion_tokens,
    }

    return ChatCompletionResponse(
        id=result.response_id or f"chatcmpl-{uuid.uuid4().hex}",
        created=int(time.time()),
        model=model,
        choices=[
            {
                "index": 0,
                "message": {"role": "assistant", "content": result.content},
                "finish_reason": "stop",
            }
        ],
        usage=_to_usage(result.usage),
    )
