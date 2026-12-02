from __future__ import annotations

import asyncio
import base64
import binascii
import mimetypes
import time
from typing import Any
from urllib.parse import urlparse

import httpx

from ..config import Settings
from ..errors import AppError
from .base import BaseProvider, ChatResult, GeneratedImage, ImageResult, UsageData

_MAX_IMAGE_BYTES = 25 * 1024 * 1024
_MAX_RETRY_DELAY_SECONDS = 30.0
# 上游把「余额/资源包耗尽」也返回 429，这类错误重试无意义，需单独识别给出可操作提示
_BALANCE_HINTS = (
    "insufficient balance",
    "no resource package",
    "insufficient_quota",
    "recharge",
)


def _parse_usage(raw: Any) -> UsageData:
    if not isinstance(raw, dict):
        return UsageData()
    prompt = int(raw.get("prompt_tokens") or 0)
    completion = int(raw.get("completion_tokens") or 0)
    total = raw.get("total_tokens")
    total = int(total) if total is not None else prompt + completion
    return UsageData(
        prompt_tokens=prompt,
        completion_tokens=completion,
        total_tokens=total,
    )


class ZhipuProvider(BaseProvider):
    """Z.AI / Zhipu OpenAI-compatible adapter using httpx directly."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(settings.timeout_seconds),
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=5),
        )

    async def close(self) -> None:
        await self._client.aclose()

    def _require_key(self) -> str:
        if not self.settings.zhipu_api_key:
            raise AppError(
                500,
                "50000",
                "Z.AI 上游凭证未配置，请设置 ZHIPU_API_KEY",
            )
        return self.settings.zhipu_api_key

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._require_key()}",
            "Content-Type": "application/json",
        }

    @staticmethod
    def _is_balance_error(message: str) -> bool:
        text = message.lower()
        return any(hint in text for hint in _BALANCE_HINTS)

    @staticmethod
    def _upstream_message(response: httpx.Response) -> str:
        message = ""
        try:
            body = response.json()
            if isinstance(body, dict):
                error = body.get("error")
                if isinstance(error, dict):
                    message = str(error.get("message") or body.get("message") or "")
                else:
                    message = str(error or body.get("message") or "")
        except ValueError:
            message = response.text
        return message.strip()[:300]

    def _map_upstream_error(self, response: httpx.Response) -> AppError:
        status = response.status_code
        message = self._upstream_message(response)
        details: dict[str, Any] = {"upstream_status": status}
        if message:
            details["upstream_message"] = message

        retry_after = response.headers.get("Retry-After")
        if status in (401, 403):
            return AppError(500, "50000", "上游凭证无效或权限不足", details=details)
        if status == 429:
            if self._is_balance_error(message):
                details["upstream_balance"] = True
                return AppError(
                    429,
                    "42900",
                    "上游账户余额不足或无可用资源包，请充值后重试",
                    details=details,
                )
            return AppError(
                429,
                "42900",
                "上游限流，请稍后重试",
                details=details,
                headers={"Retry-After": retry_after} if retry_after else None,
            )
        if status in (400, 404, 422):
            return AppError(400, "40001", "上游参数错误", details=details)
        if 500 <= status < 600:
            return AppError(502, "50000", "上游服务异常", details=details)
        return AppError(502, "50000", "上游请求失败", details=details)

    async def _retry_delay(self, response: httpx.Response | None, attempt: int) -> float:
        retry_after = response.headers.get("Retry-After") if response is not None else None
        if retry_after:
            try:
                return min(max(float(retry_after), 0.0), _MAX_RETRY_DELAY_SECONDS)
            except ValueError:
                pass
        delay = self.settings.retry_backoff_ms / 1000.0 * (2**attempt)
        return min(delay, _MAX_RETRY_DELAY_SECONDS)

    async def _post_json(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        url = f"{self.settings.zhipu_base_url}{path}"
        last_error: AppError | None = None

        for attempt in range(self.settings.max_retries + 1):
            try:
                response = await self._client.post(
                    url, headers=self._headers(), json=payload
                )
            except httpx.TimeoutException:
                last_error = AppError(504, "50000", "上游请求超时")
            except httpx.RequestError:
                last_error = AppError(502, "50000", "上游服务不可达")
            else:
                if response.status_code < 400:
                    try:
                        data = response.json()
                    except ValueError as exc:
                        raise AppError(
                            502, "50000", "上游返回格式错误"
                        ) from exc
                    if not isinstance(data, dict):
                        raise AppError(502, "50000", "上游返回格式错误")
                    return data

                error = self._map_upstream_error(response)
                # 余额/资源包耗尽同样是 429，但重试不会成功，直接抛给调用方
                balance_exhausted = bool(
                    isinstance(error.details, dict) and error.details.get("upstream_balance")
                )
                retryable = (
                    response.status_code == 429 and not balance_exhausted
                ) or 500 <= response.status_code < 600
                if not retryable or attempt >= self.settings.max_retries:
                    raise error
                last_error = error
                if attempt < self.settings.max_retries:
                    await asyncio.sleep(await self._retry_delay(response, attempt))
                continue

            if attempt < self.settings.max_retries:
                await asyncio.sleep(await self._retry_delay(None, attempt))

        raise last_error or AppError(502, "50000", "上游请求失败")

    async def chat(
        self,
        *,
        model: str,
        messages: list[dict[str, Any]],
        temperature: float | None = None,
        max_tokens: int | None = None,
        user: str | None = None,
        extra: dict[str, Any] | None = None,
    ) -> ChatResult:
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "stream": False,
        }
        if temperature is not None:
            payload["temperature"] = temperature
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens
        if user:
            payload["user_id"] = user

        for key, value in (extra or {}).items():
            if key not in {"model", "messages", "stream"}:
                payload[key] = value

        data = await self._post_json("/chat/completions", payload)
        choices = data.get("choices")
        if not isinstance(choices, list) or not choices:
            raise AppError(502, "50000", "上游未返回对话结果")

        first = choices[0] if isinstance(choices[0], dict) else {}
        message = first.get("message") if isinstance(first.get("message"), dict) else {}
        content = message.get("content")
        if content is None:
            content = message.get("reasoning_content")
        if isinstance(content, list):
            content = "".join(
                str(part.get("text") or "")
                for part in content
                if isinstance(part, dict)
            )
        if not isinstance(content, str):
            raise AppError(502, "50000", "上游对话结果格式错误")

        return ChatResult(
            content=content,
            model=str(data.get("model") or model),
            usage=_parse_usage(data.get("usage")),
            response_id=str(data.get("id") or f"chatcmpl-{time.time_ns()}"),
            raw=data,
        )

    @staticmethod
    def _content_type(url: str, header_value: str | None) -> str:
        if header_value:
            content_type = header_value.split(";", 1)[0].strip().lower()
            if content_type.startswith("image/"):
                return content_type
        guessed = mimetypes.guess_type(urlparse(url).path)[0]
        return guessed if guessed and guessed.startswith("image/") else "image/png"

    async def _download_image(self, url: str) -> tuple[bytes, str]:
        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise AppError(502, "50000", "上游返回了非法图片地址")
        try:
            response = await self._client.get(url)
        except httpx.TimeoutException as exc:
            raise AppError(504, "50000", "下载上游图片超时") from exc
        except httpx.RequestError as exc:
            raise AppError(502, "50000", "下载上游图片失败") from exc
        if response.status_code >= 400:
            raise AppError(502, "50000", "下载上游图片失败")
        if len(response.content) > _MAX_IMAGE_BYTES:
            raise AppError(502, "50000", "上游图片超过大小限制")
        if not response.content:
            raise AppError(502, "50000", "上游图片内容为空")
        return response.content, self._content_type(url, response.headers.get("content-type"))

    async def _extract_images(self, data: dict[str, Any]) -> list[GeneratedImage]:
        images: list[GeneratedImage] = []
        rows = data.get("data")
        if not isinstance(rows, list):
            return images

        for row in rows:
            if not isinstance(row, dict):
                continue
            revised_prompt = row.get("revised_prompt")
            b64_json = row.get("b64_json")
            if isinstance(b64_json, str) and b64_json:
                try:
                    content = base64.b64decode(b64_json, validate=True)
                except (binascii.Error, ValueError) as exc:
                    raise AppError(502, "50000", "上游图片 Base64 格式错误") from exc
                images.append(
                    GeneratedImage(
                        data=content,
                        content_type="image/png",
                        revised_prompt=revised_prompt,
                    )
                )
                continue

            url = row.get("url")
            if isinstance(url, str) and url:
                content, content_type = await self._download_image(url)
                images.append(
                    GeneratedImage(
                        data=content,
                        content_type=content_type,
                        revised_prompt=revised_prompt,
                    )
                )
        return images

    async def image(
        self,
        *,
        model: str,
        prompt: str,
        size: str,
        n: int = 1,
        quality: str | None = None,
        user: str | None = None,
        reference_images: list[str] | None = None,
        extra: dict[str, Any] | None = None,
    ) -> ImageResult:
        images: list[GeneratedImage] = []
        created = int(time.time())
        usage = UsageData()
        last_raw: dict[str, Any] = {}

        # 官方 /images/generations 每次只返回 1 张图；服务层用多次调用实现 n>1。
        for _ in range(n):
            payload: dict[str, Any] = {
                "model": model,
                "prompt": prompt,
                "size": size,
            }
            if quality:
                payload["quality"] = quality
            if user:
                payload["user_id"] = user
            if reference_images:
                payload["image_url"] = reference_images[0]
                if len(reference_images) > 1:
                    payload["images"] = reference_images

            for key, value in (extra or {}).items():
                if key not in {
                    "model",
                    "prompt",
                    "size",
                    "n",
                    "response_format",
                    "reference_images",
                    "quality",
                    "user",
                }:
                    payload[key] = value

            data = await self._post_json("/images/generations", payload)
            last_raw = data
            created = int(data.get("created") or created)
            usage = _parse_usage(data.get("usage"))
            batch = await self._extract_images(data)
            if not batch:
                raise AppError(502, "50000", "上游未返回图片")
            images.extend(batch)

        if len(images) < n:
            raise AppError(502, "50000", "上游返回图片数量不足")

        return ImageResult(
            images=images[:n],
            usage=usage,
            model=model,
            created=created,
            raw=last_raw,
        )
