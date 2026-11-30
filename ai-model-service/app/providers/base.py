from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class UsageData:
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


@dataclass(frozen=True)
class ChatResult:
    content: str
    model: str
    usage: UsageData
    response_id: str | None = None
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class GeneratedImage:
    data: bytes
    content_type: str = "image/png"
    revised_prompt: str | None = None


@dataclass(frozen=True)
class ImageResult:
    images: list[GeneratedImage]
    usage: UsageData
    model: str
    created: int | None = None
    raw: dict[str, Any] = field(default_factory=dict)


class BaseProvider(ABC):
    """Upstream model adapter. Routes must not depend on a concrete vendor SDK."""

    @abstractmethod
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
        raise NotImplementedError

    @abstractmethod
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
        raise NotImplementedError

    async def close(self) -> None:
        return None
