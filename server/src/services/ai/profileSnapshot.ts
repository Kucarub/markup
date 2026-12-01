import { getPrisma } from '../../lib/prisma'
import { AppError } from '../../utils/errors'

const MAX_INTRO_CHARS = 500
const MAX_TEXT_CHARS = 80

const SENSITIVE_PATTERNS: Array<[RegExp, string]> = [
  [/1[3-9]\d{9}/g, '***'],
  [/[\w.+-]+@[\w-]+\.[\w-]+/g, '***'],
  [/\b\d{17}[\dXx]\b/g, '***'],
  [/\b\d{15}\b/g, '***'],
]

function redact(value: unknown, maxChars = MAX_TEXT_CHARS): string {
  let text = typeof value === 'string' ? value : value == null ? '' : String(value)
  for (const [pattern, replacement] of SENSITIVE_PATTERNS) {
    text = text.replace(pattern, replacement)
  }
  return text.trim().slice(0, maxChars)
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string | number => typeof item === 'string' || typeof item === 'number')
    .map((item) => String(item).trim())
    .filter(Boolean)
}

export interface ArtistProfileSnapshot {
  artistId: number
  userId: number
  nickname: string
  name: string
  displayName: string
  city: string
  district: string
  years: number
  styles: string[]
  intro: string
  featuredPortfolioId: number | null
  portfolioFileIds: number[]
  portfolios: Array<{
    portfolioId: number
    fileId: number
    title: string
    featured: boolean
  }>
}

/**
 * 读取化妆师资料并生成可进入提示词的脱敏快照。
 * 只读取白名单字段；手机号、邮箱、身份证、openid、token、地址等字段不参与查询。
 */
export async function loadArtistProfileSnapshot(input: {
  artistId?: number
  userId?: number
}): Promise<ArtistProfileSnapshot> {
  if (!input.artistId && !input.userId) {
    throw AppError.badRequest('artistId 或 userId 至少提供一个')
  }

  const prisma = getPrisma()
  const artist = input.artistId
    ? await prisma.artist.findUnique({ where: { id: input.artistId } })
    : await prisma.artist.findUnique({ where: { userId: input.userId! } })
  if (!artist) throw AppError.notFound('化妆师资料不存在')
  if (input.userId && artist.userId !== input.userId) {
    throw AppError.forbidden('无权使用该化妆师资料')
  }

  const user = await prisma.userAuth.findUnique({
    where: { id: artist.userId },
    select: { nickname: true },
  })

  const portfolios = await prisma.artistPortfolio.findMany({
    where: {
      artistId: artist.id,
      type: 'image',
      status: 'online',
    },
    select: {
      id: true,
      url: true,
      title: true,
      sort: true,
    },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
  })

  const objectKeys = portfolios.map((item) => item.url)
  const files = objectKeys.length
    ? await prisma.fileObject.findMany({
        where: {
          objectKey: { in: objectKeys },
          scene: 'portfolio',
          status: 'uploaded',
        },
        select: { id: true, objectKey: true },
      })
    : []
  const fileIdByKey = new Map(files.map((file) => [file.objectKey, file.id]))

  const portfolioRows = portfolios.flatMap((item) => {
    const fileId = fileIdByKey.get(item.url)
    if (!fileId) return []
    return [
      {
        portfolioId: item.id,
        fileId,
        title: redact(item.title),
        featured: artist.featuredPortfolioId === item.id,
      },
    ]
  })

  const styleCodes = toStringArray(artist.styles)
  const dicts = styleCodes.length
    ? await prisma.dictItem.findMany({
        where: { type: 'style', code: { in: styleCodes }, enabled: true },
        select: { code: true, label: true },
      })
    : []
  const labelByCode = new Map(dicts.map((dict) => [dict.code, dict.label]))
  const styles = styleCodes.map((code) => labelByCode.get(code) || redact(code, 32))

  const nickname = redact(user?.nickname)
  const name = redact(artist.name)
  const city = redact(artist.city)
  const district = redact(artist.district)

  return {
    artistId: artist.id,
    userId: artist.userId,
    nickname,
    name,
    displayName: nickname || name,
    city,
    district,
    years: artist.years,
    styles,
    intro: redact(artist.intro, MAX_INTRO_CHARS),
    featuredPortfolioId: artist.featuredPortfolioId,
    portfolioFileIds: portfolioRows.map((row) => row.fileId),
    portfolios: portfolioRows,
  }
}
