import type { AiChatMessage, AiChatResult } from '../../ai'

export interface TextProviderChatInput {
  messages: AiChatMessage[]
  jsonMode?: boolean
  maxTokens?: number
  temperature?: number
  /** 不传时由 provider 使用 ai_config 中配置的模型。 */
  model?: string
}

export interface TextProvider {
  readonly name: string
  readonly supportsVision: boolean
  chat(input: TextProviderChatInput): Promise<AiChatResult>
}

export class TextProviderError extends Error {
  readonly code: string

  constructor(message: string, code = '50000') {
    super(message)
    this.name = 'TextProviderError'
    this.code = code
  }
}
