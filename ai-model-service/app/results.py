from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import Settings
from .errors import AppError

_SAFE_NAME = re.compile(r"^[0-9]+-[a-f0-9]{32}\.img$")


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


class ResultStore:
    """Signed, short-lived local cache for upstream-generated image bytes."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.directory = Path(__file__).resolve().parent.parent / ".tmp" / "results"
        self.directory.mkdir(parents=True, exist_ok=True)

    def _sign(self, payload: dict[str, Any]) -> str:
        body = _b64encode(
            json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
        )
        signature = _b64encode(
            hmac.new(
                self.settings.result_token_secret.encode("utf-8"),
                body.encode("ascii"),
                hashlib.sha256,
            ).digest()
        )
        return f"{body}.{signature}"

    def _cleanup(self) -> None:
        now = int(time.time())
        for path in self.directory.glob("*.img"):
            try:
                expires_at = int(path.name.split("-", 1)[0])
            except (ValueError, IndexError):
                path.unlink(missing_ok=True)
                continue
            if expires_at < now:
                path.unlink(missing_ok=True)

    def save(
        self,
        data: bytes,
        content_type: str = "image/png",
        ttl_seconds: int | None = None,
    ) -> tuple[str, str]:
        self._cleanup()
        ttl = ttl_seconds if ttl_seconds is not None else self.settings.result_ttl_seconds
        expires_at = int(time.time()) + ttl
        name = f"{expires_at}-{uuid.uuid4().hex}.img"
        (self.directory / name).write_bytes(data)

        token = self._sign(
            {
                "exp": expires_at,
                "name": name,
                "ct": content_type or "image/png",
                "nonce": uuid.uuid4().hex,
            }
        )
        url = f"{self.settings.public_base_url}/v1/results/{token}"
        expires_at_text = (
            datetime.fromtimestamp(expires_at, tz=timezone.utc)
            .isoformat(timespec="seconds")
            .replace("+00:00", "Z")
        )
        return url, expires_at_text

    def resolve(self, token: str) -> tuple[Path, str]:
        try:
            body, signature = token.split(".", 1)
        except ValueError as exc:
            raise AppError(404, "40001", "临时结果地址无效") from exc

        expected = _b64encode(
            hmac.new(
                self.settings.result_token_secret.encode("utf-8"),
                body.encode("ascii"),
                hashlib.sha256,
            ).digest()
        )
        if not hmac.compare_digest(signature, expected):
            raise AppError(404, "40001", "临时结果地址无效")

        try:
            payload = json.loads(_b64decode(body))
        except (ValueError, binascii.Error) as exc:
            raise AppError(404, "40001", "临时结果地址无效") from exc
        if not isinstance(payload, dict):
            raise AppError(404, "40001", "临时结果地址无效")

        expires_at = int(payload.get("exp") or 0)
        if expires_at < int(time.time()):
            raise AppError(410, "40001", "临时结果已过期")

        name = str(payload.get("name") or "")
        content_type = str(payload.get("ct") or "image/png")
        if not _SAFE_NAME.fullmatch(name) or not content_type.startswith("image/"):
            raise AppError(404, "40001", "临时结果地址无效")

        path = self.directory / name
        if not path.is_file():
            raise AppError(404, "40001", "临时结果不存在或已过期")
        return path, content_type
