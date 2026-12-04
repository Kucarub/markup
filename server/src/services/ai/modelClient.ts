import { env } from '../../config/env'
import { AppError } from '../../utils/errors'
import { ErrorCode } from '../../utils/response'

export type ModelErrorCode = '40001' | '40100' | '40300' | '42900' | '50000'

export interface ModelUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

export interface ModelChatInput {
  model: string
  messages: Array<{ role: string; content: unknown }>
  temperature?: number
  maxTokens?: number
  user?: string
  traceId?: string
  /** 覆盖环境变量中的模型服务地址 / 凭据，用于按 ai_config 选择 provider。 */
  apiKey?: string
  baseURL?: string
}

export interface ModelChatResult {
  content: string
  model: string
  responseId: string
  usage: ModelUsage
  latencyMs: number
}

export interface FaceFocusResult {
  x: number
  y: number
}

export interface FaceDetectionInput {
  imageBase64?: string
  imageUrl?: string
  traceId?: string
}

export interface FaceDetectionResult {
  model: string
  faces: Array<{
    bbox: number[]
    keypoints: Array<{ x: number; y: number }>
    score: number
    focus: FaceFocusResult
  }>
  focus: FaceFocusResult | null
  count: number
  latencyMs: number
}

interface UpstreamErrorBody {
  error?: { code?: string; message?: string }
}

const CODE_TO_APP_ERROR: Record<ModelErrorCode, number> = {
  '40001': ErrorCode.VALIDATION_FAILED,
  '40100': ErrorCode.UNAUTHORIZED,
  '40300': ErrorCode.FORBIDDEN,
  '42900': ErrorCode.TOO_MANY_REQUESTS,
  '50000': ErrorCode.INTERNAL_ERROR,
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function normalizeUsage(raw: unknown): ModelUsage {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    promptTokens: Number(value.prompt_tokens ?? 0),
    completionTokens: Number(value.completion_tokens ?? 0),
    totalTokens: Number(value.total_tokens ?? 0),
  }
}

export class ModelClientError extends Error {
  readonly status: number
  readonly code: ModelErrorCode
  readonly retryable: boolean
  readonly details?: unknown
  readonly retryAfterMs?: number

  constructor(input: {
    message: string
    status: number
    code?: ModelErrorCode
    retryable?: boolean
    details?: unknown
    retryAfterMs?: number
  }) {
    super(input.message)
    this.name = 'ModelClientError'
    this.status = input.status
    this.code = input.code ?? '50000'
    this.retryable = input.retryable ?? false
    this.details = input.details
    this.retryAfterMs = input.retryAfterMs
  }

  toAppError(): AppError {
    const message =
      this.code === '40100' || this.code === '40300'
        ? '模型服务凭据无效或权限不足'
        : this.message
    return new AppError(CODE_TO_APP_ERROR[this.code], message, this.details)
  }
}

function parseRetryAfterMs(header: string | null): number | undefined {
  if (!header) return undefined
  const seconds = Number(header)
  return Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : undefined
}

async function requestJson<T>(
  path: string,
  body: Record<string, unknown>,
  traceId?: string,
  override?: { apiKey?: string; baseURL?: string },
): Promise<T> {
  const apiKey = override?.apiKey || env.AI_MODEL_API_KEY
  if (!apiKey) {
    throw new ModelClientError({
      message: 'AI_MODEL_API_KEY 未配置，无法调用 Python 模型服务',
      status: 500,
    })
  }

  const url = `${(override?.baseURL || env.AI_MODEL_BASE_URL).replace(/\/$/, '')}${path}`
  let lastError: ModelClientError | undefined

  for (let attempt = 0; attempt <= env.AI_MODEL_MAX_RETRIES; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          ...(traceId ? { 'x-request-id': traceId } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(env.AI_MODEL_TIMEOUT_MS),
      })

      const payload = (await response.json().catch(() => ({}))) as T & UpstreamErrorBody
      if (response.ok) return payload

      const upstreamCode = payload.error?.code
      const code: ModelErrorCode =
        upstreamCode === '40001' ||
        upstreamCode === '40100' ||
        upstreamCode === '40300' ||
        upstreamCode === '42900'
          ? upstreamCode
          : '50000'
      const error = new ModelClientError({
        message: payload.error?.message || `模型服务返回 HTTP ${response.status}`,
        status: response.status,
        code,
        retryable: response.status === 429 || response.status >= 500,
        details: payload.error,
        retryAfterMs: parseRetryAfterMs(response.headers.get('retry-after')),
      })
      if (!error.retryable || attempt === env.AI_MODEL_MAX_RETRIES) throw error
      lastError = error
      const delay =
        error.retryAfterMs ?? env.AI_MODEL_RETRY_BACKOFF_MS * 2 ** attempt
      await sleep(Math.min(delay, 30000))
      continue
    } catch (error) {
      if (error instanceof ModelClientError) throw error
      const detail = error instanceof Error ? error.message : String(error)
      lastError = new ModelClientError({
        message: `模型服务连接失败：${detail}`,
        status: 502,
        retryable: true,
      })
      if (attempt === env.AI_MODEL_MAX_RETRIES) throw lastError
      await sleep(
        Math.min(env.AI_MODEL_RETRY_BACKOFF_MS * 2 ** attempt, 30000),
      )
    }
  }

  throw lastError ?? new ModelClientError({ message: '模型服务请求失败', status: 502 })
}

interface ChatUpstream {
  id?: string
  model?: string
  choices?: Array<{ message?: { content?: unknown } }>
  usage?: unknown
}

export async function modelChat(input: ModelChatInput): Promise<ModelChatResult> {
  const started = Date.now()
  const payload = await requestJson<ChatUpstream>(
    '/v1/chat/completions',
    {
      model: input.model,
      messages: input.messages,
      temperature: input.temperature ?? 0.3,
      max_tokens: input.maxTokens ?? 1024,
      stream: false,
      ...(input.user ? { user: input.user } : {}),
    },
    input.traceId,
    { apiKey: input.apiKey, baseURL: input.baseURL },
  )

  const content = payload.choices?.[0]?.message?.content
  if (typeof content !== 'string') {
    throw new ModelClientError({
      message: '模型服务未返回有效对话内容',
      status: 502,
    })
  }

  return {
    content,
    model: payload.model ?? input.model,
    responseId: payload.id ?? '',
    usage: normalizeUsage(payload.usage),
    latencyMs: Date.now() - started,
  }
}

interface FaceDetectionUpstream {
  model?: string
  faces?: Array<{
    bbox?: number[]
    keypoints?: Array<{ x?: number; y?: number }>
    score?: number
    focus?: { x?: number; y?: number }
  }>
  focus?: { x?: number; y?: number }
  count?: number
  latency_ms?: number
}

function parseFocus(value: { x?: number; y?: number } | undefined): FaceFocusResult | null {
  if (!value || typeof value.x !== 'number' || typeof value.y !== 'number') return null
  return { x: value.x, y: value.y }
}

/** 调用 Python 服务的 MediaPipe 人脸检测能力，只取坐标，不做身份识别。 */
export async function modelDetectFaces(
  input: FaceDetectionInput,
): Promise<FaceDetectionResult> {
  const payload = await requestJson<FaceDetectionUpstream>(
    '/v1/images/faces',
    {
      ...(input.imageBase64 ? { image_base64: input.imageBase64 } : {}),
      ...(input.imageUrl ? { image_url: input.imageUrl } : {}),
    },
    input.traceId,
  )

  return {
    model: payload.model ?? 'mediapipe-face-detection-full-range',
    faces: (payload.faces ?? []).flatMap((face) => {
      const focus = parseFocus(face.focus)
      if (!focus) return []
      return [
        {
          bbox: Array.isArray(face.bbox) ? face.bbox : [],
          keypoints: (face.keypoints ?? []).flatMap((point) =>
            typeof point.x === 'number' && typeof point.y === 'number'
              ? [{ x: point.x, y: point.y }]
              : [],
          ),
          score: typeof face.score === 'number' ? face.score : 0,
          focus,
        },
      ]
    }),
    focus: parseFocus(payload.focus),
    count: typeof payload.count === 'number' ? payload.count : 0,
    latencyMs: typeof payload.latency_ms === 'number' ? payload.latency_ms : 0,
  }
}

export async function listModelIds(traceId?: string): Promise<string[]> {
  // /v1/models 与写入接口同域；此处复用带 API Key 的 GET 请求。
  const apiKey = env.AI_MODEL_API_KEY
  if (!apiKey) {
    throw new ModelClientError({
      message: 'AI_MODEL_API_KEY 未配置，无法读取模型列表',
      status: 500,
    })
  }
  const response = await fetch(
    `${env.AI_MODEL_BASE_URL.replace(/\/$/, '')}/v1/models`,
    {
      headers: {
        'x-api-key': apiKey,
        ...(traceId ? { 'x-request-id': traceId } : {}),
      },
      signal: AbortSignal.timeout(env.AI_MODEL_TIMEOUT_MS),
    },
  )
  if (!response.ok) {
    throw new ModelClientError({
      message: `模型服务返回 HTTP ${response.status}`,
      status: response.status,
    })
  }
  const payload = (await response.json()) as { data?: Array<{ id?: string }> }
  return (payload.data ?? []).map((item) => item.id ?? '').filter(Boolean)
}
