from __future__ import annotations

from urllib.parse import urlparse

from fastapi import Request

from ..auth import ApiKeyPrincipal, ensure_model_allowed
from ..config import Settings
from ..errors import AppError


def resolve_model(
    request: Request,
    principal: ApiKeyPrincipal,
    requested_model: str | None,
    capability: str,
) -> str:
    settings: Settings = request.app.state.settings
    model = requested_model or (
        settings.model_vision if capability == "vision" else settings.model_image
    )
    info = next((item for item in settings.models if item.id == model), None)
    if info is None or capability not in info.capabilities:
        raise AppError(400, "40001", f"模型 {model} 不支持 {capability} 能力")
    ensure_model_allowed(principal, model)
    request.state.model = model
    return model


def validate_http_url(value: str, field: str) -> None:
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise AppError(400, "40001", f"{field} 必须是可访问的 http(s) URL")
