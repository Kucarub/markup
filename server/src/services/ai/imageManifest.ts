import { getPrisma } from '../../lib/prisma'
import { buildSignedPath, readObject } from '../storage'
import { AppError } from '../../utils/errors'

export interface ImageManifestItem {
  portfolioId: number
  fileId: number
  title: string
  objectKey: string
  url: string
  mimeType: string
  width: number
  height: number
  featured: boolean
  focus: { x: number; y: number } | null
}

/** 从 faceFocus JSON 中安全读取归一化焦点。 */
function readFocus(value: unknown): { x: number; y: number } | null {
  if (!value || typeof value !== 'object') return null
  const focus = (value as Record<string, unknown>).focus
  if (!focus || typeof focus !== 'object') return null
  const { x, y } = focus as Record<string, unknown>
  if (typeof x !== 'number' || typeof y !== 'number') return null
  return { x, y }
}

interface ImageSize {
  width: number
  height: number
}

function redactTitle(value: string): string {
  return value
    .replace(/1[3-9]\d{9}/g, '***')
    .replace(/[\w.+-]+@[\w-]+\.[\w-]+/g, '***')
    .trim()
    .slice(0, 80)
}

function pngSize(buffer: Buffer): ImageSize | null {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') return null
  const width = buffer.readUInt32BE(16)
  const height = buffer.readUInt32BE(20)
  if (!width || !height) return null
  return { width, height }
}

function jpegSize(buffer: Buffer): ImageSize | null {
  const sofMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ])
  let offset = 2
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1
      continue
    }
    let marker = buffer[offset + 1] ?? 0xff
    while (marker === 0xff && offset + 2 < buffer.length) {
      offset += 1
      marker = buffer[offset + 1] ?? 0xff
    }
    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      offset += 2
      continue
    }
    if (offset + 4 > buffer.length) return null
    const length = buffer.readUInt16BE(offset + 2)
    if (sofMarkers.has(marker)) {
      if (offset + 9 > buffer.length) return null
      const height = buffer.readUInt16BE(offset + 5)
      const width = buffer.readUInt16BE(offset + 7)
      return width && height ? { width, height } : null
    }
    if (length < 2) return null
    offset += 2 + length
  }
  return null
}

function webpSize(buffer: Buffer): ImageSize | null {
  if (buffer.length < 30 || buffer.toString('ascii', 0, 4) !== 'RIFF') return null
  if (buffer.toString('ascii', 8, 12) !== 'WEBP') return null
  const chunk = buffer.toString('ascii', 12, 16)

  if (chunk === 'VP8X' && buffer.length >= 30) {
    const width = 1 + buffer.readUIntLE(24, 3)
    const height = 1 + buffer.readUIntLE(27, 3)
    return { width, height }
  }

  if (chunk === 'VP8L' && buffer.length >= 25) {
    const b0 = buffer[21] ?? 0
    const b1 = buffer[22] ?? 0
    const b2 = buffer[23] ?? 0
    const b3 = buffer[24] ?? 0
    const width = 1 + (((b1 & 0x3f) << 8) | b0)
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))
    return { width, height }
  }

  if (chunk === 'VP8 ' && buffer.length >= 30) {
    const width = buffer.readUInt16LE(26) & 0x3fff
    const height = buffer.readUInt16LE(28) & 0x3fff
    return { width, height }
  }

  return null
}

function parseImageSize(buffer: Buffer, mimeType: string): ImageSize {
  if (mimeType === 'image/png') {
    const size = pngSize(buffer)
    if (size) return size
  } else if (mimeType === 'image/jpeg') {
    const size = jpegSize(buffer)
    if (size) return size
  } else if (mimeType === 'image/webp') {
    const size = webpSize(buffer)
    if (size) return size
  }
  throw AppError.badRequest(`无法解析图片尺寸：${mimeType}`)
}

/** 只从化妆师已上线真实作品构造图片清单；不读取外部 URL 或 AI 生成图。 */
export async function buildImageManifest(input: {
  artistId: number
  userId?: number
}): Promise<ImageManifestItem[]> {
  const prisma = getPrisma()
  const artist = await prisma.artist.findUnique({ where: { id: input.artistId } })
  if (!artist) throw AppError.notFound('化妆师资料不存在')
  if (input.userId && artist.userId !== input.userId) {
    throw AppError.forbidden('无权使用该化妆师的作品')
  }

  const portfolios = await prisma.artistPortfolio.findMany({
    where: {
      artistId: artist.id,
      type: 'image',
      status: 'online',
    },
    select: { id: true, url: true, title: true },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
  })
  if (portfolios.length === 0) return []

  const objectKeys = portfolios.map((item) => item.url)
  const files = await prisma.fileObject.findMany({
    where: {
      objectKey: { in: objectKeys },
      scene: 'portfolio',
      status: 'uploaded',
      mimeType: { startsWith: 'image/' },
      ...(input.userId ? { userId: input.userId } : { userId: artist.userId }),
    },
    select: {
      id: true,
      objectKey: true,
      mimeType: true,
      width: true,
      height: true,
      faceFocus: true,
    },
  })
  const fileByKey = new Map(files.map((file) => [file.objectKey, file]))

  const manifest: ImageManifestItem[] = []
  for (const portfolio of portfolios) {
    const file = fileByKey.get(portfolio.url)
    if (!file) continue

    const bytes = await readObject(file.objectKey)
    const hasSize =
      typeof file.width === 'number' &&
      typeof file.height === 'number' &&
      file.width > 0 &&
      file.height > 0
    const size = hasSize
      ? { width: file.width as number, height: file.height as number }
      : parseImageSize(bytes, file.mimeType)
    if (!hasSize) {
      await prisma.fileObject.update({
        where: { id: file.id },
        data: { width: size.width, height: size.height },
      })
    }
    manifest.push({
      portfolioId: portfolio.id,
      fileId: file.id,
      title: redactTitle(portfolio.title),
      objectKey: file.objectKey,
      url: buildSignedPath('/api/files/raw', file.objectKey),
      mimeType: file.mimeType,
      width: size.width,
      height: size.height,
      featured: artist.featuredPortfolioId === portfolio.id,
      focus: readFocus(file.faceFocus),
    })
  }

  return manifest
}
