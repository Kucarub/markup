import { Prisma } from '@prisma/client'
import { getPrisma } from '../lib/prisma'
import { AppError } from '../utils/errors'

/** 小程序 AI 生成一次 A4 宣传册消耗的积分。 */
export const AI_BROCHURE_POINT_COST = 100

type Tx = Prisma.TransactionClient

/** 原子扣减：条件更新失败即视为余额不足，避免并发下重复扣减。 */
export async function chargeAiBrochurePoints(
  tx: Tx,
  userId: number,
  templateVersion: string,
): Promise<void> {
  const result = await tx.userAuth.updateMany({
    where: { id: userId, status: 'active', points: { gte: AI_BROCHURE_POINT_COST } },
    data: { points: { decrement: AI_BROCHURE_POINT_COST } },
  })
  if (result.count !== 1) {
    const user = await tx.userAuth.findUnique({
      where: { id: userId },
      select: { points: true, status: true },
    })
    if (!user || user.status !== 'active') throw AppError.unauthorized('账号不存在或已禁用')
    throw AppError.badRequest(
      `积分不足：生成一次 A4 宣传册需要 ${AI_BROCHURE_POINT_COST} 积分，当前余额 ${user.points}`,
    )
  }

  const user = await tx.userAuth.findUnique({ where: { id: userId }, select: { points: true } })
  await tx.pointLog.create({
    data: {
      userId,
      delta: -AI_BROCHURE_POINT_COST,
      balance: user?.points ?? 0,
      reason: `AI A4 宣传册生成（${templateVersion.slice(0, 60)}）`,
    },
  })
}

/** 入队失败时退还积分，并保留一条可追溯的流水。 */
export async function refundAiBrochurePoints(
  userId: number,
  templateVersion: string,
): Promise<void> {
  await getPrisma().$transaction(async (tx) => {
    await tx.userAuth.update({
      where: { id: userId },
      data: { points: { increment: AI_BROCHURE_POINT_COST } },
    })
    const user = await tx.userAuth.findUnique({ where: { id: userId }, select: { points: true } })
    await tx.pointLog.create({
      data: {
        userId,
        delta: AI_BROCHURE_POINT_COST,
        balance: user?.points ?? 0,
        reason: `AI A4 宣传册生成失败退款（${templateVersion.slice(0, 50)}）`,
      },
    })
  })
}
