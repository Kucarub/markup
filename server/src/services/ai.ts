import { env } from '../config/env'
import { getPrisma } from '../lib/prisma'
import { decryptSensitive, encryptSensitive } from '../utils/crypto'
import { AppError } from '../utils/errors'

/** 大模型调用场景：后续业务接口统一从这里取场景枚举，避免散落字符串 */
export const AI_SCENES = [
  'chat',
  'demand_draft',
  'portfolio_copy',
  'feedback_summary',
  'brochure_a4',
] as const
export type AiScene = (typeof AI_SCENES)[number]

export const AI_PROVIDERS = [
  'deepseek',
  'zhipu',
  'openai',
  'tongyi',
  'claude',
] as const
export type AiProvider = (typeof AI_PROVIDERS)[number]

export type AiChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } }

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | AiChatContentPart[]
}

export interface AiChatResult {
  content: string
  model: string
  usage: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
  }
  latencyMs: number
}

export interface AiRuntimeConfig {
  apiKey: string | null
  baseURL: string
  model: string
  source: 'database' | 'env'
}

export interface AiPublicConfig {
  provider: string
  model: string
  baseURL: string
  apiKeyConfigured: boolean
  apiKeyMask: string | null
  source: 'database' | 'env'
}

interface DeepSeekResponse {
  model?: string
  choices?: { message?: { content?: string | null } }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
  error?: { message?: string; code?: string | number }
}

const CACHE_MS = 30 * 1000
interface CachedConfig {
  at: number
  runtime: AiRuntimeConfig
  publicConfig: AiPublicConfig
}
const cache = new Map<AiProvider, CachedConfig>()

function maskApiKey(key: string): string {
  const trimmed = key.trim()
  if (trimmed.length <= 8) return '****'
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`
}

function envRuntimeConfig(provider: AiProvider): AiRuntimeConfig {
  if (provider === 'zhipu') {
    return {
      apiKey: env.AI_MODEL_API_KEY || null,
      baseURL: env.AI_MODEL_BASE_URL,
      model: env.AI_MODEL_VISION,
      source: 'env',
    }
  }
  if (provider === 'openai') {
    return {
      apiKey: env.OPENAI_API_KEY || null,
      baseURL: env.OPENAI_BASE_URL,
      model: env.OPENAI_MODEL,
      source: 'env',
    }
  }
  if (provider === 'tongyi') {
    return {
      apiKey: env.TONGYI_API_KEY || null,
      baseURL: env.TONGYI_BASE_URL,
      model: env.TONGYI_MODEL,
      source: 'env',
    }
  }
  if (provider === 'claude') {
    return {
      apiKey: env.CLAUDE_API_KEY || null,
      baseURL: env.CLAUDE_BASE_URL,
      model: env.CLAUDE_MODEL,
      source: 'env',
    }
  }
  return {
    apiKey: env.DEEPSEEK_API_KEY || null,
    baseURL: env.DEEPSEEK_BASE_URL,
    model: env.DEEPSEEK_MODEL,
    source: 'env',
  }
}

function toPublicConfig(
  config: AiRuntimeConfig,
  mask: string | null,
  provider: AiProvider,
): AiPublicConfig {
  return {
    provider,
    model: config.model,
    baseURL: config.baseURL,
    apiKeyConfigured: Boolean(config.apiKey),
    apiKeyMask: config.apiKey ? (mask || maskApiKey(config.apiKey)) : null,
    source: config.source,
  }
}

async function loadConfig(
  provider: AiProvider,
): Promise<{ runtime: AiRuntimeConfig; publicConfig: AiPublicConfig }> {
  const row = await getPrisma().aiConfig.findUnique({ where: { provider } })
  if (!row) {
    const runtime = envRuntimeConfig(provider)
    return { runtime, publicConfig: toPublicConfig(runtime, null, provider) }
  }

  let apiKey: string | null = null
  if (row.apiKeyCipher) {
    try {
      apiKey = decryptSensitive(row.apiKeyCipher)
    } catch {
      apiKey = null
    }
  }
  const runtime: AiRuntimeConfig = {
    apiKey,
    baseURL: row.baseURL,
    model: row.model,
    source: 'database',
  }
  return { runtime, publicConfig: toPublicConfig(runtime, row.apiKeyMask, provider) }
}

async function readCache(
  provider: AiProvider,
): Promise<{ runtime: AiRuntimeConfig; publicConfig: AiPublicConfig }> {
  const cached = cache.get(provider)
  if (cached && Date.now() - cached.at < CACHE_MS) return cached
  const loaded = await loadConfig(provider)
  cache.set(provider, { at: Date.now(), ...loaded })
  return loaded
}

export function clearAiConfigCache(provider?: AiProvider): void {
  if (provider) cache.delete(provider)
  else cache.clear()
}

export async function getAiRuntimeConfig(
  provider: AiProvider = 'deepseek',
): Promise<AiRuntimeConfig> {
  return (await readCache(provider)).runtime
}

export async function getAiPublicConfig(
  provider: AiProvider = 'deepseek',
): Promise<AiPublicConfig> {
  return (await readCache(provider)).publicConfig
}

/** 后台更新配置：apiKey 省略表示保留原值，传空串表示清空；不同 provider 互不影响。 */
export async function updateAiConfig(input: {
  provider?: AiProvider
  model?: string
  baseURL?: string
  apiKey?: string
}): Promise<AiPublicConfig> {
  const provider = input.provider ?? 'deepseek'
  const defaults = envRuntimeConfig(provider)
  const row = await getPrisma().aiConfig.findUnique({ where: { provider } })
  const model = input.model || row?.model || defaults.model
  const baseURL = input.baseURL || row?.baseURL || defaults.baseURL

  let apiKeyCipher = row?.apiKeyCipher ?? null
  let apiKeyMask = row?.apiKeyMask ?? null
  if (input.apiKey !== undefined) {
    const nextKey = input.apiKey.trim()
    if (!nextKey) {
      apiKeyCipher = null
      apiKeyMask = null
    } else {
      apiKeyCipher = encryptSensitive(nextKey)
      apiKeyMask = maskApiKey(nextKey)
    }
  }

  await getPrisma().aiConfig.upsert({
    where: { provider },
    create: { provider, model, baseURL, apiKeyCipher, apiKeyMask },
    update: { model, baseURL, apiKeyCipher, apiKeyMask },
  })

  clearAiConfigCache(provider)
  return getAiPublicConfig(provider)
}

/**
 * DeepSeek OpenAI 兼容 chat/completions 封装。
 * 配置优先取后台数据库，未配置过则回退环境变量；密钥不会出现在返回内容里。
 */
export async function deepSeekChat(input: {
  scene: AiScene
  messages: AiChatMessage[]
  temperature?: number
  maxTokens?: number
  jsonMode?: boolean
}): Promise<AiChatResult> {
  const config = await getAiRuntimeConfig('deepseek')
  if (!config.apiKey) {
    throw AppError.internalError('未配置 AI 密钥，请在后台「AI 模型配置」中配置')
  }

  const started = Date.now()
  const baseURL = config.baseURL.replace(/\/$/, '')
  const body: Record<string, unknown> = {
    model: config.model,
    messages: input.messages,
    temperature: input.temperature ?? 0.3,
    max_tokens: input.maxTokens ?? 1024,
    stream: false,
  }
  if (input.jsonMode) body.response_format = { type: 'json_object' }

  let response: globalThis.Response
  try {
    response = await fetch(`${baseURL}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(env.DEEPSEEK_TIMEOUT_MS),
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw AppError.internalError(`AI 服务连接失败：${detail}`)
  }

  const payload = (await response.json().catch(() => ({}))) as DeepSeekResponse
  if (!response.ok) {
    const detail = payload.error?.message || `HTTP ${response.status}`
    throw AppError.internalError(`AI 服务请求失败：${detail}`)
  }

  const content = payload.choices?.[0]?.message?.content
  if (!content || typeof content !== 'string') {
    throw AppError.internalError('AI 服务未返回有效内容，请重试')
  }

  const usage = payload.usage || {}
  return {
    content,
    model: payload.model || config.model,
    usage: {
      promptTokens: usage.prompt_tokens ?? 0,
      completionTokens: usage.completion_tokens ?? 0,
      totalTokens: usage.total_tokens ?? 0,
    },
    latencyMs: Date.now() - started,
  }
}
