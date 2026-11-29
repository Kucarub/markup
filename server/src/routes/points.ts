import { Router } from 'express'
import { getPrisma } from '../lib/prisma'
import { requireAuth } from '../middlewares/auth'
import { asyncHandler } from '../utils/asyncHandler'
import { AppError } from '../utils/errors'

/** 用户端积分详情：仅返回当前登录人的余额与增减流水，artist / customer 共用。 */
export const pointsRouter = Router()

const LOG_LIMIT = 50

pointsRouter.get(
  '/points/me',
  requireAuth(),
  asyncHandler(async (req, res) => {
    const userId = req.auth!.uid
    const prisma = getPrisma()
    const user = await prisma.userAuth.findUnique({
      where: { id: userId },
      select: { points: true, status: true, createdAt: true },
    })
    if (!user || user.status !== 'active') throw AppError.unauthorized('账号不存在或已禁用')

    const logs = await prisma.pointLog.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: LOG_LIMIT,
      select: { id: true, delta: true, balance: true, reason: true, createdAt: true },
    })

    // 历史用户可能没有流水记录：兜底展示一条初始积分，避免余额有值但详情页空白
    const viewLogs = logs.length
      ? logs.map((log) => ({
          id: log.id,
          delta: log.delta,
          balance: log.balance,
          reason: log.reason,
          createdAt: log.createdAt.toISOString(),
        }))
      : user.points > 0
        ? [
            {
              id: 0,
              delta: user.points,
              balance: user.points,
              reason: '注册赠送（历史积分）',
              createdAt: user.createdAt.toISOString(),
            },
          ]
        : []

    res.ok({
      points: user.points,
      limit: LOG_LIMIT,
      logs: viewLogs,
    })
  }),
)
