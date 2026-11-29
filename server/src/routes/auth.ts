import { Router } from 'express'
import { z } from 'zod'
import { getPrisma } from '../lib/prisma'
import { requireAuth } from '../middlewares/auth'
import { ensureArtist } from '../services/artist'
import { ensureCustomer } from '../services/customer'
import { recordEvent } from '../services/analytics'
import { code2session } from '../services/wechat'
import { asyncHandler } from '../utils/asyncHandler'
import { AppError } from '../utils/errors'
import { issueTokenPair, verifyToken, type TokenRole } from '../utils/jwt'

export const authRouter = Router()

const refreshSchema = z.object({
  refreshToken: z.string().min(10, 'refreshToken 不能为空'),
})

const wxLoginSchema = z.object({
  code: z.string().min(1, 'code 不能为空'),
  nickname: z.string().max(64).optional(),
  avatarUrl: z.string().max(512).optional(),
  /** 邀请人 userId，仅新用户首次注册时生效 */
  inviterId: z.coerce.number().int().positive().optional(),
})

const roleSchema = z.object({
  role: z.enum(['artist', 'customer'], { invalid_type_error: '角色只能是 artist 或 customer' }),
})

/**
 * 登录态资料（E3-03 / E3-05）：
 * profileStatus 供前端路由守卫判断状态，none 表示尚未建档。
 * 客户与化妆师均无需资质审核：选角色即建档，profileStatus 恒为 approved；
 * 化妆师额外回传 profileCompleted，区分「已注册」与「已完善个人信息」。
 */
async function buildProfile(userId: number) {
  const user = await getPrisma().userAuth.findUnique({
    where: { id: userId },
    include: {
      artist: { select: { id: true, status: true, rejectReason: true, profileCompleted: true } },
      customer: { select: { id: true, status: true } },
    },
  })
  if (!user || user.status !== 'active') throw AppError.unauthorized('账号不存在或已禁用')

  const entity = user.role === 'artist' ? user.artist : user.role === 'customer' ? user.customer : null
  const profileStatus =
    user.role === 'customer' ? 'approved' : entity ? entity.status : 'none'
  const rejectReason =
    user.role === 'artist' && user.artist?.status === 'rejected' ? user.artist.rejectReason : null

  return {
    userId: user.id,
    role: user.role as 'artist' | 'customer' | null,
    needRoleSelect: !user.role,
    nickname: user.nickname,
    avatarUrl: user.avatarUrl,
    points: user.points,
    profileId: entity?.id ?? null,
    profileStatus,
    profileCompleted:
      user.role === 'artist' ? Boolean(user.artist?.profileCompleted) : user.role === 'customer',
    rejectReason,
  }
}

/** 按库内最新角色签发 token 对，避免角色切换后旧 claim 残留 */
async function issueSession(userId: number) {
  const profile = await buildProfile(userId)
  const role = (profile.role || 'guest') as TokenRole
  return { ...issueTokenPair({ uid: userId, role }), ...profile }
}

/**
 * 刷新登录态（E2-04）：用 refresh token 换新的 access + refresh。
 * 角色与 uid 原样续期，避免前端二次拉取用户信息。
 */
authRouter.post(
  '/auth/refresh',
  asyncHandler(async (req, res) => {
    const { refreshToken } = refreshSchema.parse(req.body)
    const claims = verifyToken(refreshToken, 'refresh')
    if (claims.role === 'admin') {
      throw AppError.forbidden('后台账号请使用后台刷新入口')
    }
    res.ok(issueTokenPair({ uid: claims.uid, role: claims.role }))
  }),
)

/**
 * 微信登录（E3-01）：code -> openid -> user_auth upsert -> 签发双 token。
 * 同 openid 重复登录复用同一 userId；首次登录 role 为空，返回 needRoleSelect=true。
 */
authRouter.post(
  '/auth/wx-login',
  asyncHandler(async (req, res) => {
    const { code, nickname, avatarUrl, inviterId } = wxLoginSchema.parse(req.body)
    const { openid, unionid } = await code2session(code)

    const prisma = getPrisma()
    const existing = await prisma.userAuth.findUnique({ where: { openid }, select: { id: true } })

    // 邀请人必须存在且启用；同 openid 自邀请无效。无效邀请码不影响正常注册。
    const inviter = inviterId
      ? await prisma.userAuth.findUnique({
          where: { id: inviterId },
          select: { id: true, status: true, openid: true },
        })
      : null
    const validInviter = inviter && inviter.status === 'active' && inviter.openid !== openid ? inviter : null

    // upsert 保证同一 openid 只对应一条 user_auth，避免并发首登撞唯一索引
    const user = await prisma.userAuth.upsert({
      where: { openid },
      create: {
        openid,
        unionid,
        nickname,
        avatarUrl,
        lastLoginAt: new Date(),
        invitedById: validInviter?.id ?? null,
      },
      update: {
        lastLoginAt: new Date(),
        ...(unionid ? { unionid } : {}),
        ...(nickname ? { nickname } : {}),
        ...(avatarUrl ? { avatarUrl } : {}),
      },
    })

    // 新用户注册赠送 100 积分；被邀请人的 100 分即注册默认积分，邀请人额外 +100
    if (!existing) {
      await prisma.pointLog.create({
        data: {
          userId: user.id,
          delta: 100,
          balance: user.points,
          reason: validInviter ? '注册赠送（好友邀请）' : '注册赠送',
        },
      })

      if (validInviter) {
        await prisma.$transaction(async (tx) => {
          const updated = await tx.userAuth.update({
            where: { id: validInviter.id },
            data: { points: { increment: 100 } },
            select: { points: true },
          })
          await tx.pointLog.create({
            data: {
              userId: validInviter.id,
              delta: 100,
              balance: updated.points,
              reason: `邀请注册奖励（用户 ${user.id}）`,
            },
          })
        })
      }

      void recordEvent({
        event: 'user_register',
        userId: user.id,
        props: { userId: user.id, channel: validInviter ? 'wechat_invite' : 'wechat' },
      })
    }

    res.ok(await issueSession(user.id))
  }),
)

/** 当前登录态（E3-03 / E3-05）：数据库资料 + 入驻状态 */
authRouter.get(
  '/auth/me',
  requireAuth(),
  asyncHandler(async (req, res) => {
    res.ok(await buildProfile(req.auth!.uid))
  }),
)

const avatarSchema = z.object({
  fileId: z.coerce.number().int().positive('文件 ID 不合法'),
})

/** 更新头像（E4-06）：fileId 必须是本人已上传完成的 avatar 场景文件 */
authRouter.put(
  '/auth/avatar',
  requireAuth(),
  asyncHandler(async (req, res) => {
    const { fileId } = avatarSchema.parse(req.body)
    const prisma = getPrisma()

    const file = await prisma.fileObject.findUnique({ where: { id: fileId } })
    if (!file || file.userId !== req.auth!.uid || file.scene !== 'avatar' || file.status !== 'uploaded') {
      throw AppError.badRequest('头像文件不存在或尚未上传完成')
    }

    // 存相对路径 /api/avatars/<fileId>，展示地址不随签名过期；前端按域名拼接
    await prisma.userAuth.update({
      where: { id: req.auth!.uid },
      data: { avatarUrl: `/api/avatars/${fileId}` },
    })

    res.ok(await buildProfile(req.auth!.uid))
  }),
)

/** 绑定 / 切换角色（E3-03 / E7-01）：写库后重签 token；选角色即自动建档（无需填表单/审核） */
authRouter.post(
  '/auth/role',
  requireAuth(),
  asyncHandler(async (req, res) => {
    const { role } = roleSchema.parse(req.body)
    await getPrisma().userAuth.update({ where: { id: req.auth!.uid }, data: { role } })
    if (role === 'customer') await ensureCustomer(req.auth!.uid)
    if (role === 'artist') await ensureArtist(req.auth!.uid)
    res.ok(await issueSession(req.auth!.uid))
  }),
)
