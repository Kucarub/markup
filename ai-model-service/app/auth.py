from __future__ import annotations

import hashlib
import hmac
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

import yaml
from fastapi import Depends, Request

from .config import get_settings
from .errors import AppError


@dataclass(frozen=True)
class ApiKeyPrincipal:
    tenant: str
    key_hash: str
    scopes: frozenset[str]
    allowed_models: frozenset[str]
    rpm: int
    daily_quota: int
    enabled: bool


def hash_api_key(api_key: str) -> str:
    return hashlib.sha256(api_key.encode("utf-8")).hexdigest()


def _normalize_hash(value: Any) -> str:
    text = str(value or "").strip()
    if text.lower().startswith("sha256:"):
        return text[7:].strip().lower()
    return text.lower()


class ApiKeyStore:
    """Load API key metadata from a YAML file. Only hashes are stored."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._loaded_mtime = 0.0
        self._keys: list[ApiKeyPrincipal] = []

    def reload_if_changed(self) -> None:
        try:
            mtime = self.path.stat().st_mtime
        except OSError:
            mtime = 0.0
        if mtime == self._loaded_mtime:
            return

        if not self.path.exists():
            self._keys = []
            self._loaded_mtime = mtime
            return

        with self.path.open("r", encoding="utf-8") as fh:
            data = yaml.safe_load(fh) or {}
        rows = data.get("keys") if isinstance(data, dict) else None
        if not isinstance(rows, list):
            rows = []

        keys: list[ApiKeyPrincipal] = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            key_hash = _normalize_hash(row.get("key_hash"))
            if not key_hash:
                continue
            keys.append(
                ApiKeyPrincipal(
                    tenant=str(row.get("tenant", "unknown")),
                    key_hash=key_hash,
                    scopes=frozenset(str(item) for item in (row.get("scopes") or [])),
                    allowed_models=frozenset(
                        str(item) for item in (row.get("allowed_models") or [])
                    ),
                    rpm=max(1, int(row.get("rpm", 60))),
                    daily_quota=max(1, int(row.get("daily_quota", 1000))),
                    enabled=bool(row.get("enabled", True)),
                )
            )
        self._keys = keys
        self._loaded_mtime = mtime

    def resolve(self, api_key: str) -> ApiKeyPrincipal | None:
        self.reload_if_changed()
        candidate = hash_api_key(api_key)
        for principal in self._keys:
            if hmac.compare_digest(principal.key_hash, candidate):
                return principal
        return None


async def require_api_key(request: Request) -> ApiKeyPrincipal:
    principal = getattr(request.state, "principal", None)
    if isinstance(principal, ApiKeyPrincipal):
        return principal

    api_key = request.headers.get("X-API-Key")
    if not api_key:
        raise AppError(401, "40100", "缺少 X-API-Key")
    principal = request.app.state.api_keys.resolve(api_key)
    if not principal or not principal.enabled:
        raise AppError(401, "40100", "API Key 无效或已禁用")

    request.state.principal = principal
    return principal


def require_scope(scope: str) -> Callable[..., Any]:
    async def dependency(principal: ApiKeyPrincipal = Depends(require_api_key)) -> ApiKeyPrincipal:
        if scope not in principal.scopes:
            raise AppError(403, "40300", f"当前 Key 无权调用 {scope} 能力")
        return principal

    return dependency


def ensure_model_allowed(principal: ApiKeyPrincipal, model: str) -> None:
    if principal.allowed_models and model not in principal.allowed_models:
        raise AppError(403, "40300", f"当前 Key 无权使用模型 {model}")
