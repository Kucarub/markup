import { Router } from 'express'
import { z } from 'zod'
import { getPrisma } from '../lib/prisma'
import { requireAuth } from '../middlewares/auth'
import { asyncHandler } from '../utils/asyncHandler'
import { AppError } from '../utils/errors'

/** 意见反馈：问题类型 + 建议（≤500 字）+ 最多 5 张图片 */
export const feedbackRouter = Router()

const FEEDBACK_TYPES = ['bug', 'account', 'order', 'content', 'other'] as const

export const FEEDBACK_TYPE_LABEL: Record<(typeof FEEDBACK_TYPES)[number], string> = {
  bug: '功能异常',
  account: '账号问题',
  order: '订单/预约',
  content: '化妆师/作品',
  other: '其他建议',
}

const createSchema = z.object({
  type: z.enum(FEEDBACK_TYPES, { message: '请选择问题类型' }),
  content: z.string().trim().min(1, '请填写建议内容').max(500, '建议内容最多 500 字'),
  imageFileIds: z.array(z.number().int().positive()).max(5, '最多上传 5 张图片').optional().default([]),
})

feedbackRouter.post(
  '/feedbacks',
  requireAuth(),
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body)
    const prisma = getPrisma()
    const userId = req.auth!.uid

    const imageFileIds = input.imageFileIds
    if (imageFileIds.length) {
      const files = await prisma.fileObject.findMany({
        where: {
          id: { in: imageFileIds },
          userId,
          scene: 'feedback',
          status: 'uploaded',
        },
        select: { id: true },
      })
      if (files.length !== imageFileIds.length || new Set(files.map((file) => file.id)).size !== imageFileIds.length) {
        throw AppError.badRequest('图片文件不存在或尚未上传完成')
      }
    }

    const feedback = await prisma.feedback.create({
      data: {
        userId,
        type: input.type,
        content: input.content,
        images: {
          create: imageFileIds.map((fileId, sort) => ({ fileId, sort })),
        },
      },
      select: { id: true, status: true, createdAt: true },
    })

    res.ok({
      id: feedback.id,
      status: feedback.status,
      createdAt: feedback.createdAt,
      message: '反馈已提交，感谢你的建议',
    })
  }),
)
