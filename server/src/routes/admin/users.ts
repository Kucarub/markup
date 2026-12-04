import { Router } from 'express'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { getPrisma } from '../../lib/prisma'
import { ADMIN_ALL, ADMIN_MANAGE, requireAdminRole } from '../../middlewares/adminRole'
import { requireAuth } from '../../middlewares/auth'
import { asyncHandler } from '../../utils/asyncHandler'
import { decryptAndMask, maskIdCard } from '../../utils/crypto'
import { AppError } from '../../utils/errors'
import { pageResult, paginationSchema, toPageArgs } from '../../utils/pagination'
import { addDays, dayOnly, formatDay } from '../../services/schedule'
import { buildSignedPath } from '../../services/storage'

/**
 * 后台用户管理（E12-04）。
 * 一个微信账号对应一条 user_auth，不按角色拆分用户；
 * artist / customer 只是同一用户的两份档案，可同时存在。
 * 封禁同时停用 user_auth 与对应 artist / customer 档案，
 * 业务接口（currentCustomer / resolveActor）会在下一次请求立即拒绝。
 */
export const adminUserRouter = Router()

const paramsSchema = z.object({ id: z.coerce.number().int().positive() })

const listQuery = paginationSchema.extend({
  status: z.enum(['active', 'disabled']).optional(),
  keyword: z.string().trim().max(32).optional(),
})

const statusBody = z.object({
  status: z.enum(['active', 'disabled'], { message: '账号状态不合法' }),
  reason: z.string().trim().max(255).optional(),
})

function buildWhere(query: z.infer<typeof listQuery>): Prisma.UserAuthWhereInput {
  return {
    ...(query.status ? { status: query.status } : {}),
    ...(query.keyword
      ? {
          OR: [
            { nickname: { contains: query.keyword } },
            { openid: { contains: query.keyword } },
            { artist: { name: { contains: query.keyword } } },
            { customer: { nickname: { contains: query.keyword } } },
          ],
        }
      : {}),
  }
}

/** 解封化妆师时恢复到封禁前的合理状态（已审核 → approved / 被驳回 → rejected / 未审 → pending） */
function restoreArtistStatus(artist: { auditAt: Date | null; rejectReason: string | null }): string {
  if (!artist.auditAt) return 'pending'
  return artist.rejectReason ? 'rejected' : 'approved'
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null
}

/** 宣传图输入 JSON 的小程序 logo（小程序包内资源，暂未托管为公网地址） */
const POSTER_LOGO_URL = '/assets/logo.png'
const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

function imageOrientation(
  width: number | null,
  height: number | null,
): 'portrait' | 'landscape' | 'square' | null {
  if (!width || !height) return null
  if (width > height) return 'landscape'
  if (width < height) return 'portrait'
  return 'square'
}

function weekdayLabel(day: string): string {
  return WEEKDAY_LABELS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? ''
}

interface PosterPhoto {
  url: string
  role: 'hero' | 'avatar' | 'work'
  orientation: 'portrait' | 'landscape' | 'square' | null
  tags: string[]
  focus: { x: number; y: number } | null
}

function readFocus(value: unknown): { x: number; y: number } | null {
  if (!value || typeof value !== 'object') return null
  const focus = (value as Record<string, unknown>).focus
  if (!focus || typeof focus !== 'object') return null
  const { x, y } = focus as Record<string, unknown>
  if (typeof x !== 'number' || typeof y !== 'number') return null
  return { x, y }
}

/** 用户列表（E12-04）：化妆师 / 客户统一视图 */
adminUserRouter.get(
  '/admin/users',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const query = listQuery.parse(req.query)
    const where = buildWhere(query)
    const prisma = getPrisma()

    const [list, total, allCount, disabledCount] = await Promise.all([
      prisma.userAuth.findMany({
        where,
        include: {
          artist: { select: { id: true, name: true, city: true, status: true, auditAt: true } },
          customer: { select: { id: true, nickname: true, city: true, status: true } },
          credit: { select: { score: true, level: true } },
        },
        orderBy: { id: 'desc' },
        ...toPageArgs(query),
      }),
      prisma.userAuth.count({ where }),
      prisma.userAuth.count(),
      prisma.userAuth.count({ where: { status: 'disabled' } }),
    ])

    const customerUserMap = new Map<number, number>()
    const artistUserMap = new Map<number, number>()
    for (const user of list) {
      if (user.customer) customerUserMap.set(user.customer.id, user.id)
      if (user.artist) artistUserMap.set(user.artist.id, user.id)
    }
    const customerIds = [...customerUserMap.keys()]
    const artistIds = [...artistUserMap.keys()]

    let publishedGroups: Array<{ customerId: number; _count: { _all: number } }> = []
    if (customerIds.length) {
      const grouped = await prisma.demand.groupBy({
        by: ['customerId'],
        where: { customerId: { in: customerIds } },
        _count: { _all: true },
      })
      publishedGroups = grouped
    }

    let finishedOrders: Array<{ id: number; customerId: number; artistId: number }> = []
    if (customerIds.length || artistIds.length) {
      finishedOrders = await prisma.serviceOrder.findMany({
        where: {
          status: 'finished',
          OR: [
            ...(customerIds.length ? [{ customerId: { in: customerIds } }] : []),
            ...(artistIds.length ? [{ artistId: { in: artistIds } }] : []),
          ],
        },
        select: { id: true, customerId: true, artistId: true },
      })
    }

    const publishedMap = new Map<number, number>(
      publishedGroups.map((item) => [item.customerId, item._count._all] as const),
    )
    const completedMap = new Map<number, Set<number>>()
    for (const order of finishedOrders) {
      const uid = customerUserMap.get(order.customerId) ?? artistUserMap.get(order.artistId)
      if (uid === undefined) continue
      const ids = completedMap.get(uid) ?? new Set<number>()
      ids.add(order.id)
      completedMap.set(uid, ids)
    }

    res.ok({
      ...pageResult(
        list.map((user) => ({
          userId: user.id,
          nickname: user.nickname,
          role: user.role,
          status: user.status,
          phoneMasked: user.phoneCipher ? decryptAndMask(user.phoneCipher) : null,
          createdAt: user.createdAt.toISOString(),
          lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
          credit: user.credit ? { score: user.credit.score, level: user.credit.level } : null,
          artist: user.artist,
          customer: user.customer,
          publishedDemands: user.customer ? publishedMap.get(user.customer.id) ?? 0 : 0,
          completedDemands: completedMap.get(user.id)?.size ?? 0,
        })),
        total,
        query,
      ),
      counts: { all: allCount, disabled: disabledCount },
    })
  }),
)

/** 用户详情：账号全字段 + 角色档案 + 信用与业务数据摘要（脱敏字段不返回密文） */
adminUserRouter.get(
  '/admin/users/:id',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const { id } = paramsSchema.parse(req.params)
    const prisma = getPrisma()
    const user = await prisma.userAuth.findUnique({
      where: { id },
      include: { artist: true, customer: true, credit: true },
    })
    if (!user) throw AppError.notFound('用户不存在')

    const [portfolioCount, demandCount, responseCount, serviceOrderCount, notificationCount, reportCount] =
      await Promise.all([
        user.artist
          ? prisma.artistPortfolio.count({ where: { artistId: user.artist.id } })
          : Promise.resolve(0),
        user.customer
          ? prisma.demand.count({ where: { customerId: user.customer.id } })
          : Promise.resolve(0),
        user.artist
          ? prisma.demandResponse.count({ where: { artistId: user.artist.id } })
          : Promise.resolve(0),
        user.artist
          ? prisma.serviceOrder.count({ where: { artistId: user.artist.id } })
          : user.customer
            ? prisma.serviceOrder.count({ where: { customerId: user.customer.id } })
            : Promise.resolve(0),
        prisma.notification.count({ where: { userId: id } }),
        prisma.report.count({ where: { reporterId: id } }),
      ])

    const completedDemandCount =
      user.artist || user.customer
        ? await prisma.serviceOrder.count({
            where: {
              status: 'finished',
              OR: [
                ...(user.customer ? [{ customerId: user.customer.id }] : []),
                ...(user.artist ? [{ artistId: user.artist.id }] : []),
              ],
            },
          })
        : 0

    const artist = user.artist
      ? (() => {
          const { idCardCipher, styles, ...rest } = user.artist
          return {
            ...rest,
            styles: Array.isArray(styles) ? (styles as string[]) : [],
            idCardMasked: decryptAndMask(idCardCipher, maskIdCard),
            hasIdCard: Boolean(idCardCipher),
            auditAt: iso(user.artist.auditAt),
            createdAt: user.artist.createdAt.toISOString(),
            updatedAt: user.artist.updatedAt.toISOString(),
          }
        })()
      : null

    const customer = user.customer
      ? {
          ...user.customer,
          createdAt: user.customer.createdAt.toISOString(),
          updatedAt: user.customer.updatedAt.toISOString(),
        }
      : null

    res.ok({
      userId: user.id,
      openid: user.openid,
      unionid: user.unionid,
      nickname: user.nickname,
      avatarUrl: user.avatarUrl,
      role: user.role,
      status: user.status,
      phoneMasked: user.phoneCipher ? decryptAndMask(user.phoneCipher) : null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      lastLoginAt: iso(user.lastLoginAt),
      credit: user.credit
        ? {
            score: user.credit.score,
            level: user.credit.level,
            events: user.credit.events,
            createdAt: iso(user.credit.createdAt),
            updatedAt: iso(user.credit.updatedAt),
          }
        : null,
      counts: {
        portfolios: portfolioCount,
        demands: demandCount,
        publishedDemands: demandCount,
        completedDemands: completedDemandCount,
        responses: responseCount,
        serviceOrders: serviceOrderCount,
        notifications: notificationCount,
        reports: reportCount,
      },
      artist,
      customer,
    })
  }),
)

/** 宣传图输入 JSON：按当前宣传图契约聚合化妆师资料、作品与档期 */
adminUserRouter.get(
  '/admin/users/:id/poster-json',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const { id } = paramsSchema.parse(req.params)
    const prisma = getPrisma()
    const user = await prisma.userAuth.findUnique({
      where: { id },
      include: { artist: true, credit: true },
    })
    if (!user) throw AppError.notFound('用户不存在')
    if (!user.artist) throw AppError.badRequest('该用户没有化妆师资料，无法生成 JSON')
    const artist = user.artist

    const [portfolios, schedules, serviceCount, workCount, dicts] = await Promise.all([
      prisma.artistPortfolio.findMany({
        where: { artistId: artist.id, type: 'image', status: 'online' },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
        select: { id: true, url: true, title: true, styles: true },
      }),
      prisma.artistSchedule.findMany({
        where: {
          artistId: artist.id,
          date: { gte: dayOnly(), lt: addDays(dayOnly(), 14) },
        },
        orderBy: { date: 'asc' },
        select: { date: true, state: true },
      }),
      prisma.serviceOrder.count({ where: { artistId: artist.id, status: 'finished' } }),
      prisma.artistPortfolio.count({ where: { artistId: artist.id } }),
      prisma.dictItem.findMany({
        where: { type: 'style', enabled: true },
        select: { code: true, label: true },
      }),
    ])

    const objectKeys = portfolios.map((item) => item.url)
    const files = objectKeys.length
      ? await prisma.fileObject.findMany({
          where: { objectKey: { in: objectKeys }, scene: 'portfolio', status: 'uploaded' },
          select: { objectKey: true, width: true, height: true, faceFocus: true },
        })
      : []
    const avatarMatch = user.avatarUrl?.match(/\/api\/avatars\/(\d+)/)
    const avatarFileId = avatarMatch ? Number(avatarMatch[1]) : null
    const avatarFile = avatarFileId
      ? await prisma.fileObject.findUnique({
          where: { id: avatarFileId },
          select: { faceFocus: true },
        })
      : null
    const fileByKey = new Map(files.map((file) => [file.objectKey, file]))
    const labelByCode = new Map(dicts.map((dict) => [dict.code, dict.label]))

    const toPhoto = (
      portfolio: (typeof portfolios)[number],
      role: 'hero' | 'work',
    ): PosterPhoto | null => {
      const file = fileByKey.get(portfolio.url)
      if (!file) return null
      return {
        url: buildSignedPath('/api/files/raw', portfolio.url),
        role,
        orientation: imageOrientation(file.width, file.height),
        tags: stringArray(portfolio.styles).map((code) => labelByCode.get(code) || code),
        focus: readFocus(file.faceFocus),
      }
    }

    const heroPortfolio =
      portfolios.find((item) => item.id === artist.featuredPortfolioId) || portfolios[0]
    const photos: PosterPhoto[] = []
    if (heroPortfolio) {
      const hero = toPhoto(heroPortfolio, 'hero')
      if (hero) photos.push(hero)
    }
    if (user.avatarUrl) {
      photos.push({
        url: user.avatarUrl,
        role: 'avatar',
        orientation: null,
        tags: [],
        focus: readFocus(avatarFile?.faceFocus),
      })
    }
    for (const portfolio of portfolios) {
      if (portfolio.id === heroPortfolio?.id) continue
      const work = toPhoto(portfolio, 'work')
      if (work) photos.push(work)
    }

    const availability = schedules
      .filter((item) => item.state === 'available' || item.state === 'booked')
      .map((item) => {
        const day = formatDay(item.date)
        return {
          date: `${day.slice(5, 7)}.${day.slice(8, 10)}`,
          weekday: weekdayLabel(day),
          status: item.state === 'available' ? 'open' : 'booked',
        }
      })

    res.ok({
      name: user.nickname || artist.name,
      pinyin: '',
      level: user.credit?.level ?? '',
      levelName: user.credit?.level ?? '',
      growthTag: '成长中',
      certified: true,
      city: artist.city,
      areas: artist.district ? [artist.district] : [],
      years: artist.years,
      serviceCount,
      rating: null,
      workCount,
      skills: [],
      intro: artist.intro ?? '',
      availability,
      photos,
      qrCodeUrl: '',
      logoUrl: POSTER_LOGO_URL,
      year: new Date().getFullYear(),
    })
  }),
)

/** 客户下拉选项（E12-07 代发布选人） */
adminUserRouter.get(
  '/admin/customers/options',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const { keyword } = z.object({ keyword: z.string().trim().max(32).optional() }).parse(req.query)
    const customers = await getPrisma().customer.findMany({
      where: {
        status: 'active',
        ...(keyword
          ? { OR: [{ nickname: { contains: keyword } }, { city: { contains: keyword } }] }
          : {}),
      },
      orderBy: { id: 'desc' },
      take: 50,
      select: { id: true, userId: true, nickname: true, city: true, district: true },
    })
    res.ok({ list: customers })
  }),
)

/** 封禁 / 解封（E12-04）：同步 artist / customer 档案并写 audit_log */
adminUserRouter.post(
  '/admin/users/:id/status',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_MANAGE),
  asyncHandler(async (req, res) => {
    const { id } = paramsSchema.parse(req.params)
    const input = statusBody.parse(req.body)
    const prisma = getPrisma()
    const userId = id

    const user = await prisma.userAuth.findUnique({
      where: { id: userId },
      include: {
        artist: { select: { id: true, status: true, auditAt: true, rejectReason: true } },
        customer: { select: { id: true, status: true } },
      },
    })
    if (!user) throw AppError.notFound('用户不存在')
    if (input.status === 'disabled' && (input.reason?.length ?? 0) < 2) {
      throw AppError.badRequest('封禁需填写原因')
    }

    await prisma.$transaction(async (tx) => {
      await tx.userAuth.update({ where: { id: userId }, data: { status: input.status } })
      if (user.artist) {
        const nextStatus =
          input.status === 'disabled' ? 'disabled' : restoreArtistStatus(user.artist)
        await tx.artist.update({ where: { id: user.artist.id }, data: { status: nextStatus } })
      }
      if (user.customer) {
        await tx.customer.update({
          where: { id: user.customer.id },
          data: { status: input.status },
        })
      }
      await tx.auditLog.create({
        data: {
          targetType: 'user',
          targetId: userId,
          action: input.status === 'disabled' ? 'ban' : 'unban',
          reason: input.reason ?? null,
          operatorId: req.auth!.uid,
        },
      })
    })

    res.ok({
      userId,
      status: input.status,
      artistStatus:
        input.status === 'disabled' ? 'disabled' : user.artist ? restoreArtistStatus(user.artist) : null,
      customerStatus: user.customer ? input.status : null,
    })
  }),
)
