import { getAiRuntimeConfig, type AiRuntimeConfig } from '../../ai'
import { TextProviderError, type TextProvider, type TextProviderChatInput } from './types'

export type OpenAiCompatibleProviderName = 'openai' | 'tongyi'

/** 纯函数：只构建 OpenAI 兼容请求体，不发起网络调用，便于单测断言。 */
export function buildOpenAiCompatibleRequest(
  input: TextProviderChatInput,
  config: Pick<AiRuntimeConfig, 'model'>,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: input.model || config.model,
    messages: input.messages,
    temperature: input.temperature ?? 0.3,
    max_tokens: input.maxTokens ?? 1024,
    stream: false,
  }
  if (input.jsonMode) body.response_format = { type: 'json_object' }
  return body
}

/** GPT / 通义千问共用的 P1 骨架：配置与请求体可用，但刻意不发起真实调用。 */
export function createOpenAiCompatibleProvider(
  name: OpenAiCompatibleProviderName,
): TextProvider {
  return {
    name,
    supportsVision: true,
    async chat(input: TextProviderChatInput) {
      const config = await getAiRuntimeConfig(name)
      const body = buildOpenAiCompatibleRequest(input, config)
      throw new TextProviderError(
        `${name} 为 P1 骨架，已构建请求体（model=${String(body.model)}），但未启用真实调用`,
        '40001',
      )
    },
  }
}

export const openAiProvider = createOpenAiCompatibleProvider('openai')
export const tongyiProvider = createOpenAiCompatibleProvider('tongyi')
