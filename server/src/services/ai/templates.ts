import { getPrisma } from '../../lib/prisma'
import { AppError } from '../../utils/errors'
import { resolvePrePrompt } from './prePrompt'

export const GENERATION_SCENES = ['brochure_a4'] as const
export type GenerationScene = (typeof GENERATION_SCENES)[number]

/** A4 场景仅开放两个已接通真实调用的 provider；其余骨架不允许写入模板。 */
export const BROCHURE_PROVIDERS = ['deepseek', 'zhipu'] as const
export type BrochureProvider = (typeof BROCHURE_PROVIDERS)[number]

export function parseBrochureProvider(value: unknown): BrochureProvider {
  if (value === 'deepseek' || value === 'zhipu') return value
  throw AppError.badRequest(`模板模型的 provider 不合法：${String(value)}`)
}

export interface ResolvedTemplate {
  templateId: number
  code: string
  version: number
  templateVersion: string
  provider: BrochureProvider
  prePrompt: string
  prompt: string
  referenceFileIds: Array<string | number>
  snapshot: Record<string, unknown>
}

const SENSITIVE_KEY = /(phone|mobile|tel|email|idcard|identity|address|wechat|openid|token|apikey)/i

function sanitizeString(value: string): string {
  return value
    .replace(/data:image\/[^;]+;base64,[^\s]+/gi, '[image-omitted]')
    .replace(/1[3-9]\d{9}/g, '***')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '***')
}

function sanitizeValue(value: unknown, key = '', depth = 0): unknown {
  if (typeof value === 'string') {
    if (SENSITIVE_KEY.test(key)) return '***'
    const text = sanitizeString(value)
    return text.length > 512 ? `[omitted:${text.length}]` : text
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return value
  }
  if (depth > 5) return '[depth-limit]'
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, key, depth + 1))
  }
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([childKey, child]) => [
        childKey,
        sanitizeValue(child, childKey, depth + 1),
      ]),
    )
  }
  return '[unsupported]'
}

function readByPath(input: Record<string, unknown>, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (current, segment) =>
        current && typeof current === 'object'
          ? (current as Record<string, unknown>)[segment]
          : undefined,
      input,
    )
}

function renderPrompt(prompt: string, input: Record<string, unknown>): string {
  return prompt.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, path: string) => {
    const value = readByPath(input, path)
    if (value === null || value === undefined) return ''
    if (typeof value === 'object') return JSON.stringify(sanitizeValue(value, path))
    return String(value)
  })
}

function parseReferenceFileIds(raw: unknown): Array<string | number> {
  const source = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { ids?: unknown }).ids)
      ? ((raw as { ids: unknown[] }).ids)
      : []
  return source.filter(
    (item): item is string | number =>
      typeof item === 'string' || typeof item === 'number',
  )
}

function toResolvedTemplate(
  template: {
    id: number
    code: string
    version: number
    provider: string
    prePrompt: string
    prompt: string
    referenceFileIds: unknown
  },
  input: Record<string, unknown>,
): ResolvedTemplate {
  return {
    templateId: template.id,
    code: template.code,
    version: template.version,
    templateVersion: `${template.code}@${template.version}`,
    provider: parseBrochureProvider(template.provider),
    prePrompt: resolvePrePrompt(template.prePrompt),
    prompt: renderPrompt(template.prompt, input),
    referenceFileIds: parseReferenceFileIds(template.referenceFileIds),
    snapshot: sanitizeValue(input) as Record<string, unknown>,
  }
}

/** 按 scene 取模板：优先使用调用方指定的启用模板，否则回退到最高版本。 */
export async function resolveTemplate(
  scene: GenerationScene,
  input: Record<string, unknown>,
): Promise<ResolvedTemplate> {
  const prisma = getPrisma()
  const rawId = input.templateId
  if (rawId !== undefined && rawId !== null && rawId !== '') {
    const templateId = Number(rawId)
    if (!Number.isInteger(templateId) || templateId <= 0) {
      throw AppError.badRequest('模板 ID 不合法')
    }
    const template = await prisma.aiTemplate.findFirst({
      where: { id: templateId, scene, enabled: true },
    })
    if (!template) {
      throw AppError.notFound('所选模板不存在、未启用或场景不匹配')
    }
    return toResolvedTemplate(template, input)
  }

  const template = await prisma.aiTemplate.findFirst({
    where: { scene, enabled: true },
    orderBy: { version: 'desc' },
  })
  if (!template) {
    throw AppError.notFound(`场景 ${scene} 没有启用的模板`)
  }
  return toResolvedTemplate(template, input)
}

/** 后台测试指定模板版本：不受启用状态限制。 */
export async function resolveTemplateById(
  templateId: number,
  input: Record<string, unknown>,
): Promise<ResolvedTemplate> {
  const template = await getPrisma().aiTemplate.findUnique({ where: { id: templateId } })
  if (!template) {
    throw AppError.notFound('模板不存在')
  }
  return toResolvedTemplate(template, input)
}
