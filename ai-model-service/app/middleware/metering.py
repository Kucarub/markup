from __future__ import annotations

import json
import logging
import time
import uuid

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger("ai-model-service.metering")


class MeteringMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        started = time.perf_counter()
        trace_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
        request.state.trace_id = trace_id
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-ID"] = trace_id
            return response
        finally:
            principal = getattr(request.state, "principal", None)
            usage = getattr(request.state, "usage", {}) or {}
            record = {
                "trace_id": trace_id,
                "tenant": getattr(principal, "tenant", None),
                "key_hash": getattr(principal, "key_hash", None),
                "method": request.method,
                "path": request.url.path,
                "model": getattr(request.state, "model", None),
                "status": status,
                "latency_ms": round((time.perf_counter() - started) * 1000, 2),
                "tokens": usage.get("total_tokens", 0),
                "image_count": usage.get("image_count", 0),
            }
            logger.info(json.dumps(record, ensure_ascii=False, separators=(",", ":")))
