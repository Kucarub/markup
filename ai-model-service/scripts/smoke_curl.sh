#!/usr/bin/env bash
# 非计费冒烟：健康检查、模型发现、鉴权失败、非法参数。
# 设置 SMOKE_WITH_UPSTREAM=1 / SMOKE_WITH_PAID_IMAGE=1 才会触发真实模型调用。
set -euo pipefail

BASE_URL="${SMOKE_BASE_URL:-http://127.0.0.1:8100}"
API_KEY="${SMOKE_API_KEY:-}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

if [[ -z "$API_KEY" ]]; then
  echo "缺少 SMOKE_API_KEY，请先设置服务接受的明文 Key" >&2
  exit 1
fi

request() {
  local output="$1"
  shift
  curl -sS -o "$output" -w "%{http_code}" "$@"
}

expect_status() {
  local expected="$1"
  local actual="$2"
  local body="$3"
  local label="$4"
  if [[ "$actual" != "$expected" ]]; then
    echo "FAIL ${label}: expected ${expected}, got ${actual}" >&2
    cat "$body" >&2
    exit 1
  fi
  echo "PASS ${label} (${actual})"
}

body="$TMP_DIR/healthz.json"
code="$(request "$body" "$BASE_URL/healthz")"
expect_status 200 "$code" "$body" "healthz"
grep -q '"status"[[:space:]]*:[[:space:]]*"ok"' "$body"

body="$TMP_DIR/models.json"
code="$(request "$body" -H "X-API-Key: $API_KEY" "$BASE_URL/v1/models")"
expect_status 200 "$code" "$body" "models"
grep -q 'glm-4.6v' "$body"
grep -q 'glm-image' "$body"

body="$TMP_DIR/no-key.json"
code="$(request "$body" "$BASE_URL/v1/models")"
expect_status 401 "$code" "$body" "missing api key"

body="$TMP_DIR/bad-key.json"
code="$(request "$body" -H "X-API-Key: invalid-smoke-key" "$BASE_URL/v1/models")"
expect_status 401 "$code" "$body" "invalid api key"

body="$TMP_DIR/bad-size.json"
code="$(request "$body" \
  -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -X POST "$BASE_URL/v1/images/generations" \
  --data '{"model":"glm-image","prompt":"smoke","size":"1000x1000","n":1}')"
expect_status 400 "$code" "$body" "invalid image size"

if [[ "${SMOKE_WITH_UPSTREAM:-0}" == "1" ]]; then
  body="$TMP_DIR/chat.json"
  code="$(request "$body" \
    -H "X-API-Key: $API_KEY" \
    -H "Content-Type: application/json" \
    -X POST "$BASE_URL/v1/chat/completions" \
    --data '{"model":"glm-4.6v","messages":[{"role":"user","content":"用一句话介绍你自己。"}]}')"
  expect_status 200 "$code" "$body" "chat completion"
fi

if [[ "${SMOKE_WITH_PAID_IMAGE:-0}" == "1" ]]; then
  body="$TMP_DIR/image.json"
  code="$(request "$body" \
    -H "X-API-Key: $API_KEY" \
    -H "Content-Type: application/json" \
    -X POST "$BASE_URL/v1/images/generations" \
    --data '{"model":"glm-image","prompt":"一只坐在窗台上的小猫","size":"1280x1280","n":2,"response_format":"url"}')"
  expect_status 200 "$code" "$body" "image generation n=2"
  count="$(grep -o '"url"' "$body" | wc -l | tr -d ' ')" || count=0
  if [[ "$count" != "2" ]]; then
    echo "FAIL image generation: expected 2 urls, got ${count}" >&2
    cat "$body" >&2
    exit 1
  fi
  echo "PASS image generation returned 2 urls"
fi

echo "ALL SMOKE CHECKS PASSED"
