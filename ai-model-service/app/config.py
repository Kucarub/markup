from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")


def _env(name: str, default: str | None = None) -> str | None:
    value = os.getenv(name)
    return value if value not in (None, "") else default


def _env_bool(name: str, default: bool) -> bool:
    value = _env(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    value = _env(name)
    return int(value) if value is not None else default


def _env_float(name: str, default: float) -> float:
    value = _env(name)
    return float(value) if value is not None else default


@dataclass(frozen=True)
class ModelInfo:
    id: str
    owned_by: str
    capabilities: tuple[str, ...]


@dataclass(frozen=True)
class Settings:
    service_name: str
    service_version: str
    host: str
    port: int
    zhipu_base_url: str
    zhipu_api_key: str | None
    require_zhipu_key: bool
    model_vision: str
    model_image: str
    models: tuple[ModelInfo, ...]
    result_ttl_seconds: int
    result_token_secret: str
    public_base_url: str
    api_keys_file: Path
    timeout_seconds: float
    max_retries: int
    retry_backoff_ms: int
    image_size_min: int
    image_size_max: int
    image_size_step: int
    image_default_size: str
    image_max_reference_images: int
    image_max_prompt_chars: int
    log_level: str

    @property
    def allowed_sizes(self) -> set[str]:
        return {
            f"{w}x{h}"
            for w in range(self.image_size_min, self.image_size_max + 1, self.image_size_step)
            for h in range(self.image_size_min, self.image_size_max + 1, self.image_size_step)
        }


def _load_yaml(path: Path) -> dict[str, Any]:
    if not path.exists():
        raise RuntimeError(f"配置文件不存在：{path}")
    with path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh) or {}
    if not isinstance(data, dict):
        raise RuntimeError(f"配置文件格式错误（顶层需为对象）：{path}")
    return data


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    config_path = Path(_env("CONFIG_FILE", str(ROOT / "config.yaml")))
    raw = _load_yaml(config_path)

    service = raw.get("service") or {}
    upstream = raw.get("upstream") or {}
    generation = raw.get("generation") or {}
    image_cfg = generation.get("image") or {}
    model_rows = raw.get("models") or []

    models = tuple(
        ModelInfo(
            id=str(row["id"]),
            owned_by=str(row.get("owned_by", "zhipu")),
            capabilities=tuple(row.get("capabilities") or []),
        )
        for row in model_rows
    )

    zhipu_key = _env("ZHIPU_API_KEY")
    require_key = _env_bool("REQUIRE_ZHIPU_KEY", True)
    if require_key and not zhipu_key:
        raise RuntimeError(
            "ZHIPU_API_KEY 未配置；如仅做本地健康检查可设置 REQUIRE_ZHIPU_KEY=false"
        )

    settings = Settings(
        service_name=str(service.get("name", "ai-model-service")),
        service_version=str(service.get("version", "0.1.0")),
        host=_env("HOST", "0.0.0.0") or "0.0.0.0",
        port=_env_int("PORT", 8100),
        zhipu_base_url=(_env("ZHIPU_BASE_URL") or str(upstream.get("base_url", "https://api.z.ai/api/paas/v4"))).rstrip("/"),
        zhipu_api_key=zhipu_key,
        require_zhipu_key=require_key,
        model_vision=_env("AI_MODEL_VISION") or str(upstream.get("vision_model", "glm-4.6v")),
        model_image=_env("AI_MODEL_IMAGE") or str(upstream.get("image_model", "glm-image")),
        models=models,
        result_ttl_seconds=_env_int("RESULT_URL_TTL_SECONDS", int(generation.get("result_ttl_seconds", 900))),
        result_token_secret=_env("RESULT_TOKEN_SECRET") or "dev-only-change-me",
        public_base_url=(_env("PUBLIC_BASE_URL") or "http://127.0.0.1:8100").rstrip("/"),
        api_keys_file=Path(_env("API_KEYS_FILE", str(ROOT / "config" / "api_keys.yaml"))),
        timeout_seconds=_env_float("UPSTREAM_TIMEOUT_SECONDS", float(upstream.get("timeout_seconds", 120))),
        max_retries=_env_int("UPSTREAM_MAX_RETRIES", int(upstream.get("max_retries", 2))),
        retry_backoff_ms=_env_int("UPSTREAM_RETRY_BACKOFF_MS", int(upstream.get("retry_backoff_ms", 500))),
        image_size_min=int(image_cfg.get("size_min", 512)),
        image_size_max=int(image_cfg.get("size_max", 2048)),
        image_size_step=int(image_cfg.get("size_step", 32)),
        image_default_size=str(image_cfg.get("default_size", "1280x1280")),
        image_max_reference_images=int(image_cfg.get("max_reference_images", 4)),
        image_max_prompt_chars=int(image_cfg.get("max_prompt_chars", 1000)),
        log_level=(_env("LOG_LEVEL") or "info").lower(),
    )

    if settings.result_ttl_seconds < 60:
        raise RuntimeError("RESULT_URL_TTL_SECONDS 不能小于 60")
    if settings.image_size_step <= 0 or settings.image_size_min > settings.image_size_max:
        raise RuntimeError("图片尺寸配置不合法")
    return settings
