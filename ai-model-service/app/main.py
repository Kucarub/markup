from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.openapi.utils import get_openapi
from fastapi.responses import FileResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .auth import ApiKeyStore, require_api_key
from .config import get_settings
from .errors import AppError
from .middleware.metering import MeteringMiddleware
from .middleware.ratelimit import RateLimitMiddleware
from .providers.zhipu import ZhipuProvider
from .results import ResultStore
from .routes import chat, faces, images

logger = logging.getLogger("ai-model-service")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    logging.basicConfig(
        level=getattr(logging, settings.log_level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    app.state.settings = settings
    app.state.api_keys = ApiKeyStore(settings.api_keys_file)
    app.state.provider = ZhipuProvider(settings)
    app.state.results = ResultStore(settings)
    try:
        yield
    finally:
        await app.state.provider.close()


app = FastAPI(
    title="AI Model Service",
    description="OpenAI-compatible multi-tenant model capability service.",
    version="0.1.0",
    lifespan=lifespan,
)

app.include_router(chat.router)
app.include_router(images.router)
app.include_router(faces.router)

# 先注册限流，再注册计量；最终计量中间件在最外层，可记录限流拒绝的请求。
app.add_middleware(RateLimitMiddleware)
app.add_middleware(MeteringMiddleware)


def _error_response(exc: AppError) -> JSONResponse:
    return JSONResponse(
        exc.body(), status_code=exc.status_code, headers=exc.headers or None
    )


@app.exception_handler(AppError)
async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
    return _error_response(exc)


@app.exception_handler(RequestValidationError)
async def handle_validation_error(
    _: Request, exc: RequestValidationError
) -> JSONResponse:
    details = [
        {
            "loc": list(item.get("loc") or []),
            "msg": str(item.get("msg") or "参数错误"),
        }
        for item in exc.errors()
    ]
    return _error_response(AppError(400, "40001", "请求参数错误", details=details[:20]))


@app.exception_handler(StarletteHTTPException)
async def handle_http_exception(
    _: Request, exc: StarletteHTTPException
) -> JSONResponse:
    code = {
        401: "40100",
        403: "40300",
        404: "40001",
        405: "40001",
    }.get(exc.status_code, "50000")
    return _error_response(AppError(exc.status_code, code, str(exc.detail)))


@app.exception_handler(Exception)
async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    logger.exception(
        "unhandled_error trace_id=%s path=%s",
        getattr(request.state, "trace_id", ""),
        request.url.path,
    )
    return _error_response(AppError(500, "50000", "服务内部错误"))


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/v1/models")
async def list_models(
    request: Request, _: Any = Depends(require_api_key)
) -> dict[str, Any]:
    settings = request.app.state.settings
    return {
        "object": "list",
        "data": [
            {
                "id": model.id,
                "object": "model",
                "created": 0,
                "owned_by": model.owned_by,
                "capabilities": list(model.capabilities),
            }
            for model in settings.models
        ],
    }


@app.get("/v1/results/{token}")
async def get_result(token: str, request: Request) -> FileResponse:
    path, content_type = request.app.state.results.resolve(token)
    return FileResponse(path, media_type=content_type)


def _custom_openapi() -> dict[str, Any]:
    if app.openapi_schema:
        return app.openapi_schema
    schema = get_openapi(
        title=app.title,
        description=app.description,
        version=app.version,
        routes=app.routes,
    )
    schema.setdefault("components", {}).setdefault("securitySchemes", {})[
        "ApiKeyAuth"
    ] = {"type": "apiKey", "in": "header", "name": "X-API-Key"}
    for path in (
        "/v1/models",
        "/v1/chat/completions",
        "/v1/images/generations",
        "/v1/images/faces",
    ):
        operation = (schema.get("paths", {}).get(path) or {}).get("post") or (
            schema.get("paths", {}).get(path) or {}
        ).get("get")
        if isinstance(operation, dict):
            operation["security"] = [{"ApiKeyAuth": []}]
    app.openapi_schema = schema
    return schema


app.openapi = _custom_openapi
