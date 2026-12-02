import { env } from '../../../config/env'
import { getAiRuntimeConfig } from '../../ai'
import { ModelClientError, modelChat } from '../modelClient'
import type { TextProvider, TextProviderChatInput } from './types'

/**
 * 智谱视觉模型：复用 Python ai-model-service 的 /v1/chat/completions。
 * 该服务负责把 OpenAI 兼容消息（可含 base64 data URI 图片）转发给 glm-4.6v。
 */
export const zhipuProvider: TextProvider = {
  name: 'zhipu',
  supportsVision: true,

  async chat(input: TextProviderChatInput) {
    const config = await getAiRuntimeConfig('zhipu')
    // 本机 Python 视觉服务用服务端 .env 的 AI_MODEL_API_KEY 鉴权；
    // 后台 zhipu 配置里的旧密钥可能不同，优先用与 Python 服务同源的环境变量。
    const apiKey = env.AI_MODEL_API_KEY || config.apiKey
    if (!apiKey) {
      throw new Error('未配置 AI_MODEL_API_KEY 或智谱视觉模型密钥，无法调用视觉模型')
    }

    try {
      const result = await modelChat({
        model: input.model ?? config.model,
        messages: input.messages,
        temperature: input.temperature ?? 0.3,
        maxTokens: input.maxTokens,
        apiKey,
        baseURL: config.baseURL || env.AI_MODEL_BASE_URL,
      })
      return {
        content: result.content,
        model: result.model,
        usage: result.usage,
        latencyMs: result.latencyMs,
      }
    } catch (error) {
      if (error instanceof ModelClientError) throw error.toAppError()
      throw error
    }
  },
}
