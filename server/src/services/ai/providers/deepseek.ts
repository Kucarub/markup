import { deepSeekChat } from '../../ai'
import type { TextProvider, TextProviderChatInput } from './types'

/** 本期唯一真实文本模型实现；当前 DeepSeek 文本模型不接收图片输入。 */
export const deepSeekProvider: TextProvider = {
  name: 'deepseek',
  supportsVision: false,

  async chat(input: TextProviderChatInput) {
    return deepSeekChat({
      scene: 'brochure_a4',
      messages: input.messages,
      jsonMode: input.jsonMode,
      maxTokens: input.maxTokens,
      temperature: input.temperature,
    })
  },
}
