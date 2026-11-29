import { Router } from 'express'
import { z } from 'zod'
import { getPrisma } from '../../lib/prisma'
import { ADMIN_ALL, ADMIN_MANAGE, requireAdminRole } from '../../middlewares/adminRole'
import { requireAuth } from '../../middlewares/auth'
import { asyncHandler } from '../../utils/asyncHandler'
import { AppError } from '../../utils/errors'
import { pageResult, paginationSchema, toPageArgs } from '../../utils/pagination'

/**
 * 通用积分管理（artist / customer 共用）。
 * 积分值存 user_auth.points，每次变动写 point_log，后台调整同时写 audit_log。
 */
export const adminPointRouter = Router()

const paramsSchema = z.object({ userId: z.coerce.number().int().positive() })

const listQuery = paginationSchema.extend({
  keyword: z.string().trim().max(32).optional(),
  status: z.enum(['active', 'disabled']).optional(),
})

const adjustSchema = z.object({
  delta: z.coerce.number().int().refine((value) => value !== 0, '积分变动不能为 0'),
  reason: z.string().trim().min(2, '请填写调整原因').max(128, '调整原因不超过 128 字'),
})

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null
}

function buildWhere(query: z.infer<typeof listQuery>) {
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

/** 积分用户列表 */
adminPointRouter.get(
  '/admin/points',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const query = listQuery.parse(req.query)
    const where = buildWhere(query)
    const prisma = getPrisma()
    const [list, total] = await Promise.all([
      prisma.userAuth.findMany({
        where,
        include: {
          artist: { select: { id: true, name: true, city: true } },
          customer: { select: { id: true, nickname: true, city: true } },
        },
        orderBy: [{ points: 'desc' }, { id: 'desc' }],
        ...toPageArgs(query),
      }),
      prisma.userAuth.count({ where }),
    ])

    res.ok(
      pageResult(
        list.map((user) => ({
          userId: user.id,
          nickname: user.nickname,
          openid: user.openid,
          role: user.role,
          status: user.status,
          points: user.points,
          artistName: user.artist?.name ?? null,
          customerNickname: user.customer?.nickname ?? null,
          createdAt: user.createdAt.toISOString(),
          lastLoginAt: iso(user.lastLoginAt),
        })),
        total,
        query,
      ),
    )
  }),
)

/** 用户积分详情与最近 50 条流水 */
adminPointRouter.get(
  '/admin/points/:userId',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const { userId } = paramsSchema.parse(req.params)
    const user = await getPrisma().userAuth.findUnique({
      where: { id: userId },
      include: {
        artist: { select: { id: true, name: true } },
        customer: { select: { id: true, nickname: true } },
        pointLogs: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: { operator: { select: { username: true } } },
        },
      },
    })
    if (!user) throw AppError.notFound('用户不存在')

    res.ok({
      userId: user.id,
      nickname: user.nickname,
      openid: user.openid,
      role: user.role,
      status: user.status,
      points: user.points,
      artistName: user.artist?.name ?? null,
      customerNickname: user.customer?.nickname ?? null,
      createdAt: user.createdAt.toISOString(),
      logs: user.pointLogs.map((log) => ({
        id: log.id,
        delta: log.delta,
        balance: log.balance,
        reason: log.reason,
        operator: log.operator?.username ?? '系统',
        createdAt: log.createdAt.toISOString(),
      })),
    })
  }),
)

/** 调整积分：delta 正增负减，不允许扣成负数 */
adminPointRouter.post(
  '/admin/points/:userId/adjust',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_MANAGE),
  asyncHandler(async (req, res) => {
    const { userId } = paramsSchema.parse(req.params)
    const { delta, reason } = adjustSchema.parse(req.body)
    const prisma = getPrisma()
    const user = await prisma.userAuth.findUnique({
      where: { id: userId },
      select: { id: true, points: true },
    })
    if (!user) throw AppError.notFound('用户不存在')

    const balance = user.points + delta
    if (balance < 0) throw AppError.badRequest('积分不足，不能扣减为负数')

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.userAuth.update({
        where: { id: userId },
        data: { points: balance },
      })
      const log = await tx.pointLog.create({
        data: { userId, delta, balance, reason, operatorId: req.auth!.uid },
      })
      await tx.auditLog.create({
        data: {
          targetType: 'point',
          targetId: userId,
          action: 'adjust',
          reason,
          operatorId: req.auth!.uid,
        },
      })
      return { saved, log }
    })

    res.ok({ userId, points: updated.saved.points, logId: updated.log.id })
  }),
)
