import { z } from 'zod'
import { AppError } from '../../utils/errors'

const cropSchema = z.object({
  objectFit: z.enum(['cover', 'contain']),
  objectPosition: z
    .string()
    .regex(/^\d+(\.\d+)?%\s+\d+(\.\d+)?%$/, 'objectPosition 必须为 x% y% 格式'),
  scale: z.number().min(1).max(1.3),
})

const outputSchema = z.object({
  pageTitle: z.string().trim().min(1).max(40),
  html: z.string().trim().min(1).max(20000),
  crops: z.record(cropSchema).default({}),
  warnings: z.array(z.string().max(200)).max(20).default([]),
})

export interface BrochureCrop {
  objectFit: 'cover' | 'contain'
  objectPosition: string
  scale: number
}

export interface BrochureOutput {
  pageTitle: string
  html: string
  crops: Record<string, BrochureCrop>
  warnings: string[]
}

function stripMarkdownFence(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
}

/** 解析文本模型输出；HTML 内容安全由后续 htmlSanitizer 负责。 */
export function parseBrochureOutput(
  raw: string,
  allowedFileIds: Array<string | number>,
): BrochureOutput {
  let parsed: unknown
  try {
    parsed = JSON.parse(stripMarkdownFence(raw))
  } catch {
    throw AppError.badRequest('模型输出不是合法 JSON，无法生成 A4 宣传册')
  }

  const result = outputSchema.safeParse(parsed)
  if (!result.success) {
    const issue = result.error.issues[0]
    const path = issue?.path.join('.') || 'root'
    throw AppError.badRequest(`模型输出字段不合法：${path} ${issue?.message || ''}`.trim())
  }

  const allowed = new Set(allowedFileIds.map((id) => String(id)))
  for (const fileId of Object.keys(result.data.crops)) {
    if (!allowed.has(fileId)) {
      throw AppError.badRequest(`模型返回了未知图片的裁切参数：${fileId}`)
    }
  }

  return result.data
}
