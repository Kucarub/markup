import { env } from '../../../config/env'
import { getAiRuntimeConfig, type AiChatMessage, type AiRuntimeConfig } from '../../ai'
import { TextProviderError, type TextProvider, type TextProviderChatInput } from './types'

function messageText(content: AiChatMessage['content']): string {
  if (typeof content === 'string') return content
  return content
    .map((part) => (part.type === 'text' ? part.text : `[${part.type}]`))
    .join('\n')
}

/** 纯函数：只构建 Claude 请求体与请求头，不发起网络调用，便于单测断言。 */
export function buildClaudeRequest(
  input: TextProviderChatInput,
  config: Pick<AiRuntimeConfig, 'model'>,
): Record<string, unknown> {
  const system = input.messages
    .filter((message) => message.role === 'system')
    .map((message) => messageText(message.content))
    .join('\n')
  const body: Record<string, unknown> = {
    model: input.model || config.model,
    messages: input.messages
      .filter((message) => message.role !== 'system')
      .map((message) => ({ role: message.role, content: messageText(message.content) })),
    max_tokens: input.maxTokens ?? 1024,
    temperature: input.temperature ?? 0.3,
  }
  const systemPrompt = [system, input.jsonMode ? '只输出一个 JSON 对象' : '']
    .filter(Boolean)
    .join('\n')
  if (systemPrompt) body.system = systemPrompt
  return body
}

export function buildClaudeHeaders(apiKey: string, apiVersion: string): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': apiVersion,
  }
}

/** Claude P1 骨架：配置、请求体与请求头可用，但刻意不发起真实调用。 */
export const claudeProvider: TextProvider = {
  name: 'claude',
  supportsVision: true,

  async chat(input: TextProviderChatInput) {
    const config = await getAiRuntimeConfig('claude')
    const body = buildClaudeRequest(input, config)
    const headers = buildClaudeHeaders(config.apiKey || '', env.CLAUDE_API_VERSION)
    throw new TextProviderError(
      `claude 为 P1 骨架，已构建请求体（model=${String(body.model)}，headers=${Object.keys(headers).join(',')}），但未启用真实调用`,
      '40001',
    )
  },
}
