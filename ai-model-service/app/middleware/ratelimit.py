from __future__ import annotations

import math
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timezone

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from ..auth import ApiKeyPrincipal
from ..errors import AppError


class RateLimiter:
    """In-process sliding-window limiter; sufficient for a single service instance."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._windows: dict[str, deque[float]] = defaultdict(deque)
        self._daily: dict[str, tuple[str, int]] = {}

    def check(self, principal: ApiKeyPrincipal) -> None:
        now = time.monotonic()
        today = datetime.now(timezone.utc).date().isoformat()
        minute_key = f"{principal.key_hash}:minute"
        day_key = f"{principal.key_hash}:day"

        with self._lock:
            window = self._windows[minute_key]
            cutoff = now - 60.0
            while window and window[0] <= cutoff:
                window.popleft()

            if len(window) >= principal.rpm:
                retry_after = max(1, math.ceil(60 - (now - window[0])))
                raise AppError(
                    429,
                    "42900",
                    "调用过于频繁，请稍后重试",
                    headers={"Retry-After": str(retry_after)},
                )

            stored_day, used = self._daily.get(day_key, (today, 0))
            if stored_day != today:
                stored_day, used = today, 0
            if used >= principal.daily_quota:
                tomorrow = datetime.now(timezone.utc).replace(
                    hour=0, minute=0, second=0, microsecond=0
                )
                retry_after = max(1, math.ceil((tomorrow.timestamp() - time.time())))
                raise AppError(
                    429,
                    "42900",
                    "今日调用配额已用尽",
                    headers={"Retry-After": str(retry_after)},
                )

            window.append(now)
            self._daily[day_key] = (stored_day, used + 1)


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, limiter: RateLimiter | None = None) -> None:
        super().__init__(app)
        self.limiter = limiter or RateLimiter()

    async def dispatch(self, request: Request, call_next):
        skip_paths = (
            "/healthz",
            "/docs",
            "/redoc",
            "/openapi.json",
            "/v1/results/",
        )
        if request.url.path.startswith(skip_paths):
            return await call_next(request)

        api_key = request.headers.get("X-API-Key")
        if api_key:
            principal = request.app.state.api_keys.resolve(api_key)
            if principal and principal.enabled:
                request.state.principal = principal
                try:
                    self.limiter.check(principal)
                except AppError as exc:
                    return JSONResponse(
                        exc.body(),
                        status_code=exc.status_code,
                        headers=exc.headers,
                    )
        return await call_next(request)
