from __future__ import annotations

import base64
import binascii
import time
from typing import Any
from urllib.parse import urlparse

import cv2
import httpx
import mediapipe as mp
import numpy as np
from fastapi import APIRouter, Depends, Request
from mediapipe.tasks.python import vision
from mediapipe.tasks.python.core.base_options import BaseOptions

from ..auth import require_scope
from ..errors import AppError
from ..models import (
    FaceDetectionRequest,
    FaceDetectionResponse,
    FaceFocus,
    FaceItem,
)

router = APIRouter()

MODEL_ID = "mediapipe-face-detection-short-range"
MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/face_detector/"
    "blaze_face_short_range/float16/1/blaze_face_short_range.tflite"
)
MAX_IMAGE_BYTES = 10 * 1024 * 1024
# 模型固定 0.5 阈值；更严格的过滤交给请求里的 threshold，避免反复重建检测器。
MODEL_MIN_CONFIDENCE = 0.5
MODEL_DOWNLOAD_TIMEOUT_SECONDS = 20.0

_detector: Any | None = None


def _get_detector() -> Any:
    global _detector
    if _detector is None:
        try:
            with httpx.Client(timeout=MODEL_DOWNLOAD_TIMEOUT_SECONDS) as client:
                response = client.get(MODEL_URL)
                response.raise_for_status()
            options = vision.FaceDetectorOptions(
                base_options=BaseOptions(model_asset_buffer=response.content),
                running_mode=mp.tasks.vision.RunningMode.IMAGE,
                min_detection_confidence=MODEL_MIN_CONFIDENCE,
            )
            _detector = vision.FaceDetector.create_from_options(options)
        except Exception as exc:
            raise AppError(500, "50000", "人脸检测模型加载失败") from exc
    return _detector


def _detect(image_rgb: np.ndarray) -> list[Any]:
    mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=image_rgb)
    return list(_get_detector().detect(mp_image).detections or [])


def _read_base64(value: str) -> bytes:
    text = value
    if text.startswith("data:"):
        if "," not in text:
            raise AppError(400, "40001", "image_base64 data URI 格式错误")
        text = text.split(",", 1)[1]
    try:
        raw = base64.b64decode(text, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AppError(400, "40001", "image_base64 格式错误") from exc
    if not raw:
        raise AppError(400, "40001", "图片内容为空")
    if len(raw) > MAX_IMAGE_BYTES:
        raise AppError(400, "40001", "图片超过 10MB 限制")
    return raw


async def _read_url(value: str) -> bytes:
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise AppError(400, "40001", "image_url 必须是可访问的 http(s) URL")
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            response = await client.get(value)
            response.raise_for_status()
            raw = response.content
    except httpx.HTTPError as exc:
        raise AppError(502, "50000", "拉取图片失败") from exc
    if not raw:
        raise AppError(400, "40001", "图片内容为空")
    if len(raw) > MAX_IMAGE_BYTES:
        raise AppError(400, "40001", "图片超过 10MB 限制")
    return raw


def _decode_image(raw: bytes) -> np.ndarray:
    image = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise AppError(400, "40001", "无法解码图片，请检查图片格式")
    return image


def _build_focus(
    keypoints: list[dict[str, float]], x1: float, y1: float, x2: float, y2: float
) -> FaceFocus:
    """优先取双眼中点，并下移一点，避免裁切时切掉下巴。"""
    if len(keypoints) >= 2:
        # MediaPipe 顺序：0 右眼、1 左眼、2 鼻尖、3 嘴、4 右耳、5 左耳
        right_eye, left_eye = keypoints[0], keypoints[1]
        x = (right_eye["x"] + left_eye["x"]) / 2
        y = (right_eye["y"] + left_eye["y"]) / 2 + (y2 - y1) * 0.12
    else:
        x = (x1 + x2) / 2
        y = y1 + (y2 - y1) * 0.42
    return FaceFocus(
        x=round(min(1.0, max(0.0, x)), 4),
        y=round(min(1.0, max(0.0, y)), 4),
    )


@router.post("/v1/images/faces", response_model=FaceDetectionResponse)
async def detect_faces(
    payload: FaceDetectionRequest,
    request: Request,
    _: Any = Depends(require_scope("vision")),
) -> FaceDetectionResponse:
    started = time.monotonic()
    raw = (
        _read_base64(payload.image_base64)
        if payload.image_base64
        else await _read_url(payload.image_url or "")
    )
    image = _decode_image(raw)
    detections = _detect(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
    height, width = image.shape[:2]

    items: list[FaceItem] = []
    for detection in detections:
        score = float(detection.categories[0].score) if detection.categories else 0.0
        if score < payload.threshold:
            continue
        # Tasks API 的 bounding_box 是像素坐标；对外统一输出归一化坐标。
        box = detection.bounding_box
        x1 = max(0.0, float(box.origin_x) / width)
        y1 = max(0.0, float(box.origin_y) / height)
        x2 = min(1.0, (float(box.origin_x) + float(box.width)) / width)
        y2 = min(1.0, (float(box.origin_y) + float(box.height)) / height)
        keypoints = [
            {"x": float(point.x), "y": float(point.y)}
            for point in (detection.keypoints or [])
        ]
        items.append(
            FaceItem(
                bbox=[round(x1, 4), round(y1, 4), round(x2, 4), round(y2, 4)],
                keypoints=keypoints[:6],
                score=round(score, 4),
                focus=_build_focus(keypoints, x1, y1, x2, y2),
            )
        )

    # 主体：置信度与面积的综合最大者；合影时更可能落在主要人物上。
    items.sort(
        key=lambda item: item.score
        * (item.bbox[2] - item.bbox[0])
        * (item.bbox[3] - item.bbox[1]),
        reverse=True,
    )
    items = items[: payload.max_faces]

    request.state.usage = {
        "prompt_tokens": 0,
        "completion_tokens": 0,
        "total_tokens": 0,
        "image_count": 0,
    }
    return FaceDetectionResponse(
        model=MODEL_ID,
        faces=items,
        focus=items[0].focus if items else None,
        count=len(items),
        latency_ms=int((time.monotonic() - started) * 1000),
    )
