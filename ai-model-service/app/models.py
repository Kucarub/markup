from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ImageURL(BaseModel):
    model_config = ConfigDict(extra="allow")

    url: str = Field(min_length=1)
    detail: str | None = None


class ContentPart(BaseModel):
    model_config = ConfigDict(extra="allow")

    type: Literal["text", "image_url"]
    text: str | None = None
    image_url: ImageURL | None = None

    @field_validator("image_url", mode="before")
    @classmethod
    def normalize_image_url(cls, value: Any) -> Any:
        if isinstance(value, str):
            return {"url": value}
        return value

    @model_validator(mode="after")
    def check_payload(self) -> "ContentPart":
        if self.type == "text" and (self.text is None or self.text == ""):
            raise ValueError("text 类型内容不能为空")
        if self.type == "image_url" and self.image_url is None:
            raise ValueError("image_url 类型内容缺少 url")
        return self


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="allow")

    role: str = Field(min_length=1)
    content: str | list[ContentPart]
    name: str | None = None

    @model_validator(mode="after")
    def check_content(self) -> "ChatMessage":
        if isinstance(self.content, str) and self.content == "":
            raise ValueError("content 不能为空")
        if isinstance(self.content, list) and not self.content:
            raise ValueError("content 不能为空数组")
        return self


class ChatCompletionRequest(BaseModel):
    model_config = ConfigDict(extra="allow")

    model: str | None = None
    messages: list[ChatMessage] = Field(min_length=1)
    temperature: float | None = Field(default=None, ge=0, le=2)
    max_tokens: int | None = Field(default=None, ge=1, le=8192)
    stream: bool = False
    user: str | None = None

    @field_validator("stream")
    @classmethod
    def reject_stream(cls, value: bool) -> bool:
        if value:
            raise ValueError("暂不支持 stream=true")
        return value


class ImageGenerationRequest(BaseModel):
    model_config = ConfigDict(extra="allow")

    model: str | None = None
    prompt: str = Field(min_length=1, max_length=2000)
    size: str | None = None
    n: int = Field(default=1, ge=1, le=4)
    response_format: Literal["url", "b64_json"] = "url"
    reference_images: list[str] = Field(default_factory=list, max_length=4)
    quality: str | None = None
    user: str | None = None


class Usage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    image_count: int = 0


class ChatCompletionResponse(BaseModel):
    id: str
    object: Literal["chat.completion"] = "chat.completion"
    created: int
    model: str
    choices: list[dict[str, Any]]
    usage: Usage


class ImageResultItem(BaseModel):
    url: str | None = None
    b64_json: str | None = None
    revised_prompt: str | None = None
    expires_at: str | None = None


class ImageGenerationResponse(BaseModel):
    created: int
    data: list[ImageResultItem]
    model: str
    usage: Usage


class ErrorResponse(BaseModel):
    error: dict[str, Any]
