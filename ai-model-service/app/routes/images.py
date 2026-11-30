from __future__ import annotations

import base64
import time
from typing import Any

from fastapi import APIRouter, Depends, Request

from ..auth import ApiKeyPrincipal, require_scope
from ..errors import AppError
from ..models import (
    ImageGenerationRequest,
    ImageGenerationResponse,
    ImageResultItem,
    Usage,
)
from .common import resolve_model, validate_http_url

router = APIRouter()


@router.post("/v1/images/generations", response_model=ImageGenerationResponse)
async def image_generations(
    payload: ImageGenerationRequest,
    request: Request,
    principal: ApiKeyPrincipal = Depends(require_scope("image")),
) -> ImageGenerationResponse:
    settings = request.app.state.settings
    model = resolve_model(request, principal, payload.model, "image")

    size = payload.size or settings.image_default_size
    if size not in settings.allowed_sizes:
        raise AppError(
            400,
            "40001",
            f"非法 size：{size}",
            details={
                "min": settings.image_size_min,
                "max": settings.image_size_max,
                "step": settings.image_size_step,
            },
        )

    if len(payload.prompt) > settings.image_max_prompt_chars:
        raise AppError(
            400,
            "40001",
            f"prompt 超过 {settings.image_max_prompt_chars} 字符限制",
        )
    if len(payload.reference_images) > settings.image_max_reference_images:
        raise AppError(
            400,
            "40001",
            f"reference_images 最多 {settings.image_max_reference_images} 张",
        )
    for index, url in enumerate(payload.reference_images):
        validate_http_url(url, f"reference_images[{index}]")

    if payload.quality not in (None, "hd", "standard"):
        raise AppError(400, "40001", "quality 只支持 hd 或 standard")

    extra: dict[str, Any] = dict(payload.model_extra or {})
    for key in (
        "model",
        "prompt",
        "size",
        "n",
        "response_format",
        "reference_images",
        "quality",
        "user",
    ):
        extra.pop(key, None)

    result = await request.app.state.provider.image(
        model=model,
        prompt=payload.prompt,
        size=size,
        n=payload.n,
        quality=payload.quality,
        user=payload.user,
        reference_images=payload.reference_images,
        extra=extra,
    )

    data: list[ImageResultItem] = []
    for image in result.images[: payload.n]:
        if payload.response_format == "b64_json":
            data.append(
                ImageResultItem(
                    b64_json=base64.b64encode(image.data).decode("ascii"),
                    revised_prompt=image.revised_prompt,
                )
            )
        else:
            url, expires_at = request.app.state.results.save(
                image.data, image.content_type
            )
            data.append(
                ImageResultItem(
                    url=url,
                    expires_at=expires_at,
                    revised_prompt=image.revised_prompt,
                )
            )

    request.state.usage = {
        "image_count": len(data),
        "total_tokens": result.usage.total_tokens,
    }

    return ImageGenerationResponse(
        created=result.created or int(time.time()),
        data=data,
        model=model,
        usage=Usage(
            prompt_tokens=result.usage.prompt_tokens,
            completion_tokens=result.usage.completion_tokens,
            total_tokens=result.usage.total_tokens,
            image_count=len(data),
        ),
    )
