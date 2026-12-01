import { getPrisma } from '../../lib/prisma'
import { AppError } from '../../utils/errors'
import type { AiChatContentPart, AiChatMessage } from '../ai'
import { buildSignedPath } from '../storage'
import type { ImageManifestItem } from './imageManifest'
import type { ArtistProfileSnapshot } from './profileSnapshot'

const MAX_REFERENCE_IMAGES = 4

function parseReferenceIds(ids: Array<string | number>): number[] {
  const parsed = ids.map((value) => {
    const id = typeof value === 'number' ? value : Number(value)
    if (!Number.isInteger(id) || id <= 0) {
      throw AppError.badRequest(`参考图 fileId 不合法：${String(value)}`)
    }
    return id
  })
  if (parsed.length > MAX_REFERENCE_IMAGES) {
    throw AppError.badRequest(`参考图最多 ${MAX_REFERENCE_IMAGES} 张`)
  }
  return parsed
}

/** 参考图只是模型上下文，不进入 image_manifest，也不会被写入最终 PDF。 */
export async function loadReferenceImageUrls(
  ids: Array<string | number>,
): Promise<string[]> {
  const fileIds = parseReferenceIds(ids)
  if (fileIds.length === 0) return []

  const rows = await getPrisma().fileObject.findMany({
    where: {
      id: { in: fileIds },
      scene: { in: ['ai_reference', 'ai_input'] },
      status: 'uploaded',
      mimeType: { startsWith: 'image/' },
    },
    select: { id: true, objectKey: true },
  })
  const byId = new Map(rows.map((row) => [row.id, row.objectKey]))
  const missing = fileIds.filter((id) => !byId.has(id))
  if (missing.length > 0) {
    throw AppError.badRequest(`参考图不存在或未上传完成：${missing.join(', ')}`)
  }

  return fileIds.map((id) => buildSignedPath('/api/files/raw', byId.get(id)!))
}

export async function buildBrochureMessages(input: {
  prePrompt: string
  stylePrompt: string
  profile: ArtistProfileSnapshot
  imageManifest: ImageManifestItem[]
  referenceFileIds: Array<string | number>
  supportsVision: boolean
}): Promise<AiChatMessage[]> {
  const referenceIds = parseReferenceIds(input.referenceFileIds)
  if (referenceIds.length > 0 && !input.supportsVision) {
    throw AppError.badRequest('当前模型不支持参考图，请改用支持视觉输入的模型或清空模板参考图')
  }

  const referenceUrls = await loadReferenceImageUrls(referenceIds)
  const payload = {
    style_prompt: input.stylePrompt,
    artist_profile: input.profile,
    image_manifest: input.imageManifest.map((item) => ({
      fileId: item.fileId,
      title: item.title,
      url: item.url,
      width: item.width,
      height: item.height,
      featured: item.featured,
    })),
    instruction: '只使用 image_manifest 中的图片作为最终作品图；参考图不可作为作品图输出。',
  }
  const text = JSON.stringify(payload, null, 2)

  const userContent: string | AiChatContentPart[] =
    referenceUrls.length === 0
      ? text
      : [
          { type: 'text', text },
          ...referenceUrls.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
        ]

  return [
    { role: 'system', content: input.prePrompt },
    { role: 'user', content: userContent },
  ]
}
