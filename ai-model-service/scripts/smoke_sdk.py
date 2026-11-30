#!/usr/bin/env python3
"""OpenAI Python SDK 冒烟；默认只测非计费接口。"""
from __future__ import annotations

import os
import sys

from openai import OpenAI


def main() -> None:
    base_url = os.getenv("SMOKE_BASE_URL", "http://127.0.0.1:8100").rstrip("/")
    api_key = os.getenv("SMOKE_API_KEY")
    if not api_key:
        raise SystemExit("缺少 SMOKE_API_KEY")

    client = OpenAI(
        api_key=api_key,
        base_url=f"{base_url}/v1",
        default_headers={"X-API-Key": api_key},
    )

    models = client.models.list()
    model_ids = {item.id for item in models.data}
    expected = {"glm-4.6v", "glm-image"}
    if not expected.issubset(model_ids):
        raise SystemExit(f"模型列表缺少 {sorted(expected - model_ids)}")
    print("PASS models via OpenAI SDK")

    if os.getenv("SMOKE_WITH_UPSTREAM") == "1":
        content: object = "用中文一句话介绍你自己。"
        image_url = os.getenv("SMOKE_IMAGE_URL")
        if image_url:
            content = [
                {"type": "text", "text": "请用中文描述这张图片。"},
                {"type": "image_url", "image_url": {"url": image_url}},
            ]
        response = client.chat.completions.create(
            model=os.getenv("SMOKE_VISION_MODEL", "glm-4.6v"),
            messages=[{"role": "user", "content": content}],  # type: ignore[list-item]
        )
        text = response.choices[0].message.content
        if not text:
            raise SystemExit("chat completion 返回内容为空")
        print("PASS chat completion via OpenAI SDK")

    if os.getenv("SMOKE_WITH_PAID_IMAGE") == "1":
        response = client.images.generate(
            model=os.getenv("SMOKE_IMAGE_MODEL", "glm-image"),
            prompt="一只坐在窗台上的小猫",
            size="1280x1280",
            n=2,
            response_format="url",
        )
        urls = [item.url for item in response.data if item.url]
        if len(urls) != 2:
            raise SystemExit(f"image generation 期望 2 个 URL，实际 {len(urls)} 个")
        print("PASS image generation n=2 via OpenAI SDK")

    print("ALL SDK SMOKE CHECKS PASSED")


if __name__ == "__main__":
    sys.exit(main())
