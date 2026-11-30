# ai-model-service

Python 通用模型能力服务：对外提供 OpenAI 兼容接口，只处理模型调用、租户鉴权、限流、计量与临时产物，不依赖本项目的 MySQL、Redis 或对象存储。

## 能力边界

- 对外接口：`GET /healthz`、`GET /v1/models`、`POST /v1/chat/completions`、`POST /v1/images/generations`。
- 临时产物：`GET /v1/results/{token}`，由 `response_format=url` 返回，带 HMAC 签名与 TTL。
- 鉴权：`X-API-Key`，服务端只保存 SHA-256 hash；scopes 当前为 `vision` / `image`。
- 错误码：`40001` 参数错误、`40100` Key 无效、`40300` scope 不足、`42900` 限流、`50000` 上游异常。
- 服务不创建用户、不写业务数据库；API Key 只是调用凭据。

## 本地启动

要求 Python 3.11+。

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
cp config/api_keys.example.yaml config/api_keys.yaml
python scripts/gen_key.py --tenant wechat-markup
```

把 `gen_key.py` 输出的那一项替换 `config/api_keys.yaml` 里的示例项。明文 Key 只交给调用方保存，不提交到 Git。

仅验证健康检查和接口契约时，可不配真实上游 Key：

```bash
REQUIRE_ZHIPU_KEY=false uvicorn app.main:app --host 0.0.0.0 --port 8100
```

正式调用必须配置：

```bash
# 写入 .env
ZHIPU_API_KEY=your-real-key
REQUIRE_ZHIPU_KEY=true
PUBLIC_BASE_URL=http://your-public-host:8100
RESULT_TOKEN_SECRET=replace-with-random-secret
```

Docker：

```bash
docker build -t wechat-markup-ai-model:latest .
docker run --rm -p 8100:8100 \
  -e REQUIRE_ZHIPU_KEY=false \
  -e ZHIPU_API_KEY \
  wechat-markup-ai-model:latest
```

## 调用示例

```bash
curl http://127.0.0.1:8100/healthz

curl -H "X-API-Key: $SMOKE_API_KEY" \
  http://127.0.0.1:8100/v1/models

curl -H "X-API-Key: $SMOKE_API_KEY" \
  -H 'Content-Type: application/json' \
  -X POST http://127.0.0.1:8100/v1/chat/completions \
  -d '{
    "model": "glm-4.6v",
    "messages": [{
      "role": "user",
      "content": [
        {"type": "text", "text": "请用中文描述这张图片"},
        {"type": "image_url", "image_url": {"url": "https://example.com/a.png"}}
      ]
    }]
  }'

curl -H "X-API-Key: $SMOKE_API_KEY" \
  -H 'Content-Type: application/json' \
  -X POST http://127.0.0.1:8100/v1/images/generations \
  -d '{"model":"glm-image","prompt":"一只小猫","size":"1280x1280","n":2,"response_format":"url"}'
```

## 冒烟测试

```bash
export SMOKE_API_KEY='前面生成的明文 Key'
bash scripts/smoke_curl.sh

pip install -r requirements-dev.txt
python scripts/smoke_sdk.py
```

默认只测非计费路径。真实模型调用需要显式开启：

```bash
SMOKE_WITH_UPSTREAM=1 python scripts/smoke_sdk.py
SMOKE_WITH_PAID_IMAGE=1 python scripts/smoke_sdk.py
```

`SMOKE_IMAGE_URL` 可给 SDK 脚本传一张公网图片，用于验证 `image_url` 视觉输入。

## 已知上游约束

- 模型 ID 已按 Z.AI 官方文档核实：`glm-4.6v`、`glm-image`。
- `glm-image` 官方每次只返回 1 张图片 URL；本服务的 `n=2` 会调用上游两次，产生两次计费。
- 官方图像 API 未文档化 `n` / `response_format` / `reference_images`；`response_format` 与服务层 TTL 由本服务实现，`reference_images` 目前向下游透传为 `image_url`（单张）或 `images`（多张），上线前需按控制台实际支持情况联调确认。
- GLM-Image 输入上限为 1000 字符；`config.yaml` 的 `max_prompt_chars` 与该值一致。
- 上游图片 URL 官方称 30 天有效；本服务下载后转成本地签名 URL，默认 15 分钟有效，供 Node 侧及时拉取并落库。
