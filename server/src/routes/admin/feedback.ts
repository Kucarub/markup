import { Router } from 'express'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { getPrisma } from '../../lib/prisma'
import { ADMIN_ALL, ADMIN_MANAGE, requireAdminRole } from '../../middlewares/adminRole'
import { requireAuth } from '../../middlewares/auth'
import { buildSignedPath } from '../../services/storage'
import { asyncHandler } from '../../utils/asyncHandler'
import { AppError } from '../../utils/errors'
import { pageResult, paginationSchema, toPageArgs } from '../../utils/pagination'

/**
 * 后台意见反馈：列表支持状态 / 类型 / 关键字筛选与分页，详情返回完整内容与图片；
 * 待处理反馈可由管理员标记「已处理」或「已忽略」，并同步写审计日志。
 * 图片按 fileId 换取短期签名路径，后台 <img> 无需携带 token 即可预览。
 */
export const adminFeedbackRouter = Router()

const FEEDBACK_TYPES = ['bug', 'account', 'order', 'content', 'other'] as const
const FEEDBACK_STATUS = ['pending', 'handled', 'ignored'] as const

const TYPE_LABEL: Record<(typeof FEEDBACK_TYPES)[number], string> = {
  bug: '功能异常',
  account: '账号问题',
  order: '订单/预约',
  content: '化妆师/作品',
  other: '其他建议',
}

const listQuery = paginationSchema.extend({
  status: z.enum(FEEDBACK_STATUS).optional(),
  type: z.enum(FEEDBACK_TYPES).optional(),
  keyword: z.string().trim().max(64).optional(),
})

const handleBody = z.object({
  action: z.enum(['handled', 'ignored'], { message: '处理动作不合法' }),
  note: z.string().trim().max(500, '处理备注不超过 500 字').optional(),
})

function typeLabel(type: string): string {
  return TYPE_LABEL[type as (typeof FEEDBACK_TYPES)[number]] || type
}

adminFeedbackRouter.get(
  '/admin/feedbacks',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const query = listQuery.parse(req.query)
    const prisma = getPrisma()

    const buildWhere = (withStatus: boolean): Prisma.FeedbackWhereInput => ({
      ...(withStatus && query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.keyword
        ? {
            OR: [
              { content: { contains: query.keyword } },
              { handleResult: { contains: query.keyword } },
              { user: { nickname: { contains: query.keyword } } },
              { user: { openid: { contains: query.keyword } } },
            ],
          }
        : {}),
    })

    const [list, total, grouped] = await Promise.all([
      prisma.feedback.findMany({
        where: buildWhere(true),
        include: {
          user: { select: { id: true, nickname: true, openid: true, role: true } },
          _count: { select: { images: true } },
        },
        orderBy: [{ status: 'asc' }, { id: 'desc' }],
        ...toPageArgs(query),
      }),
      prisma.feedback.count({ where: buildWhere(true) }),
      prisma.feedback.groupBy({
        by: ['status'],
        where: buildWhere(false),
        _count: { _all: true },
      }),
    ])

    const counts = { all: 0, pending: 0, handled: 0, ignored: 0 }
    grouped.forEach((item) => {
      if (item.status in counts) counts[item.status as keyof typeof counts] = item._count._all
      counts.all += item._count._all
    })

    res.ok({
      ...pageResult(
        list.map((item) => ({
          id: item.id,
          type: item.type,
          typeLabel: typeLabel(item.type),
          content: item.content,
          status: item.status,
          handleResult: item.handleResult,
          imageCount: item._count.images,
          user: {
            id: item.user.id,
            nickname: item.user.nickname || `用户${item.user.id}`,
            role: item.user.role,
            openid: item.user.openid,
          },
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        })),
        total,
        query,
      ),
      counts,
    })
  }),
)

adminFeedbackRouter.get(
  '/admin/feedbacks/:id',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const { id } = z.object({ id: z.coerce.number().int().positive('反馈不存在') }).parse(req.params)
    const prisma = getPrisma()
    const feedback = await prisma.feedback.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, nickname: true, openid: true, role: true, status: true } },
        images: { orderBy: [{ sort: 'asc' }, { id: 'asc' }], select: { id: true, fileId: true, sort: true } },
      },
    })
    if (!feedback) throw AppError.notFound('反馈不存在')

    const fileIds = feedback.images.map((image) => image.fileId)
    const files = fileIds.length
      ? await prisma.fileObject.findMany({
          where: { id: { in: fileIds }, status: 'uploaded' },
          select: { id: true, objectKey: true },
        })
      : []
    const fileById = new Map(files.map((file) => [file.id, file]))

    res.ok({
      id: feedback.id,
      type: feedback.type,
      typeLabel: typeLabel(feedback.type),
      content: feedback.content,
      status: feedback.status,
      handleResult: feedback.handleResult,
      user: {
        id: feedback.user.id,
        nickname: feedback.user.nickname || `用户${feedback.user.id}`,
        role: feedback.user.role,
        status: feedback.user.status,
        openid: feedback.user.openid,
      },
      images: feedback.images.map((image) => {
        const file = fileById.get(image.fileId)
        return {
          fileId: image.fileId,
          sort: image.sort,
          url: file ? buildSignedPath('/api/files/raw', file.objectKey) : null,
        }
      }),
      createdAt: feedback.createdAt.toISOString(),
      updatedAt: feedback.updatedAt.toISOString(),
    })
  }),
)

adminFeedbackRouter.post(
  '/admin/feedbacks/:id/handle',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_MANAGE),
  asyncHandler(async (req, res) => {
    const { id } = z.object({ id: z.coerce.number().int().positive('反馈不存在') }).parse(req.params)
    const { action, note } = handleBody.parse(req.body)
    const prisma = getPrisma()

    const feedback = await prisma.feedback.findUnique({
      where: { id },
      select: { id: true, status: true },
    })
    if (!feedback) throw AppError.notFound('反馈不存在')
    if (feedback.status !== 'pending') throw AppError.conflict('该反馈已处理，请勿重复操作')

    const label = action === 'handled' ? '已处理' : '已忽略'
    const handleResult = note ? `${label}：${note}` : label
    await prisma.$transaction([
      prisma.feedback.update({
        where: { id },
        data: { status: action, handleResult },
      }),
      prisma.auditLog.create({
        data: {
          targetType: 'feedback',
          targetId: id,
          action: action === 'handled' ? 'handle' : 'ignore',
          reason: handleResult,
          operatorId: req.auth!.uid,
        },
      }),
    ])

    res.ok({ id, status: action, handleResult })
  }),
)
