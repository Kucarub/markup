import { claudeProvider } from './claude'
import { deepSeekProvider } from './deepseek'
import { openAiProvider, tongyiProvider } from './openaiCompatible'
import { zhipuProvider } from './zhipu'
import { TextProviderError, type TextProvider } from './types'

const registry = new Map<string, TextProvider>([
  [deepSeekProvider.name, deepSeekProvider],
  [zhipuProvider.name, zhipuProvider],
  [openAiProvider.name, openAiProvider],
  [tongyiProvider.name, tongyiProvider],
  [claudeProvider.name, claudeProvider],
])

export function registerTextProvider(provider: TextProvider): void {
  registry.set(provider.name, provider)
}

/** 按 ai_config.provider 选择文本模型实现。 */
export function getTextProvider(name: string): TextProvider {
  const provider = registry.get(name.trim().toLowerCase())
  if (!provider) {
    throw new TextProviderError(`未实现的文本模型 provider：${name}`, '40001')
  }
  return provider
}

export function listTextProviders(): string[] {
  return [...registry.keys()]
}

export { claudeProvider } from './claude'
export { buildClaudeHeaders, buildClaudeRequest } from './claude'
export { deepSeekProvider } from './deepseek'
export { zhipuProvider } from './zhipu'
export {
  createOpenAiCompatibleProvider,
  openAiProvider,
  tongyiProvider,
  buildOpenAiCompatibleRequest,
} from './openaiCompatible'
export type { OpenAiCompatibleProviderName } from './openaiCompatible'
export type { TextProvider, TextProviderChatInput } from './types'
export { TextProviderError } from './types'
