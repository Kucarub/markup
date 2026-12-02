import { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { getPrisma } from '../lib/prisma'
import { requireAuth } from '../middlewares/auth'
import { buildImageManifest } from '../services/ai/imageManifest'
import { loadArtistProfileSnapshot } from '../services/ai/profileSnapshot'
import { chargeAiBrochurePoints, refundAiBrochurePoints } from '../services/points'
import { buildSignedPath } from '../services/storage'
import {
  GENERATION_SCENES,
  resolveTemplate,
} from '../services/ai/templates'
import { asyncHandler } from '../utils/asyncHandler'
import { AppError } from '../utils/errors'
import { enqueueGeneration } from '../workers/generation'

export const aiGenerateRouter = Router()

const createSchema = z.object({
  scene: z.enum(GENERATION_SCENES),
  input: z.record(z.unknown()),
  idempotencyKey: z.string().trim().min(1).max(128),
})

const listSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20),
})

const taskIdSchema = z.coerce.number().int().positive()

/** 小程序选择风格用：只返回 A4 场景已启用的模板，不暴露提示词和参考图配置。 */
aiGenerateRouter.get(
  '/ai/templates',
  requireAuth('artist', 'customer', 'guest'),
  asyncHandler(async (_req, res) => {
    const templates = await getPrisma().aiTemplate.findMany({
      where: { scene: 'brochure_a4', enabled: true },
      orderBy: [{ code: 'asc' }, { version: 'desc' }],
      select: { id: true, code: true, name: true, version: true, provider: true },
    })
    res.ok(
      templates.map((item) => ({
        ...item,
        label: `${item.name}@${item.version}`,
      })),
    )
  }),
)

aiGenerateRouter.post(
  '/ai/generate',
  requireAuth('artist', 'customer', 'guest'),
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body)
    const userId = req.auth!.uid
    const prisma = getPrisma()

    const existing = await prisma.aiGenerationTask.findUnique({
      where: {
        userId_idempotencyKey: {
          userId,
          idempotencyKey: input.idempotencyKey,
        },
      },
    })
    if (existing) {
      res.ok(existing)
      return
    }

    const remark = input.input.remark
    if (remark !== undefined && remark !== null) {
      if (typeof remark !== 'string') throw AppError.badRequest('备注必须是文字')
      if (remark.trim().length > 500) throw AppError.badRequest('备注最多 500 字')
      input.input.remark = remark.trim()
    }

    const isA4 = input.scene === 'brochure_a4'
    let profile: Awaited<ReturnType<typeof loadArtistProfileSnapshot>> | undefined
    let imageManifest: Awaited<ReturnType<typeof buildImageManifest>> | undefined
    if (isA4) {
      const artistId = z.coerce.number().int().positive().parse(input.input.artistId)
      profile = await loadArtistProfileSnapshot({ artistId, userId })
      imageManifest = await buildImageManifest({ artistId, userId })
      if (imageManifest.length === 0) {
        throw AppError.badRequest('请先上传并上线至少一张作品图')
      }
    }

    const resolved = await resolveTemplate(input.scene, input.input)
    const snapshot = isA4 && profile && imageManifest
      ? {
          ...resolved.snapshot,
          profile,
          imageFileIds: imageManifest.map((item) => item.fileId),
        }
      : resolved.snapshot

    const task = await prisma.$transaction(async (tx) => {
      if (isA4) {
        await chargeAiBrochurePoints(tx, userId, resolved.templateVersion)
      }
      return tx.aiGenerationTask.create({
        data: {
          userId,
          scene: input.scene,
          templateVersion: resolved.templateVersion,
          idempotencyKey: input.idempotencyKey,
          inputSnapshot: snapshot as Prisma.InputJsonValue,
          status: 'queued',
          step: isA4 ? 'profile' : 'vision',
          traceId: req.traceId,
        },
      })
    })

    try {
      await enqueueGeneration({
        taskId: task.id,
        userId,
        scene: input.scene,
        templateVersion: resolved.templateVersion,
        provider: resolved.provider,
        prompt: resolved.prompt,
        remark: typeof input.input.remark === 'string' ? input.input.remark : undefined,
        referenceFileIds: resolved.referenceFileIds,
        prePrompt: resolved.prePrompt,
        profile,
        imageManifest,
        traceId: req.traceId,
      })
    } catch (error) {
      const detail = (error as Error).message.slice(0, 1000)
      const message = `生成任务入队失败：${detail}`
      await prisma.aiGenerationTask.update({
        where: { id: task.id },
        data: { status: 'failed', error: message },
      })
      if (isA4) {
        await refundAiBrochurePoints(userId, resolved.templateVersion)
      }
      throw AppError.internalError(message)
    }

    res.ok(task)
  }),
)

aiGenerateRouter.get(
  '/ai/tasks/:id',
  requireAuth('artist', 'customer', 'guest'),
  asyncHandler(async (req, res) => {
    const id = taskIdSchema.parse(req.params.id)
    const task = await getPrisma().aiGenerationTask.findFirst({
      where: { id, userId: req.auth!.uid },
    })
    if (!task) throw AppError.notFound('生成任务不存在')

    const fileIds = Array.isArray(task.resultFileIds)
      ? task.resultFileIds.filter((id): id is number => typeof id === 'number')
      : []
    const files = fileIds.length
      ? await getPrisma().fileObject.findMany({
          where: { id: { in: fileIds } },
          select: { id: true, objectKey: true, mimeType: true },
        })
      : []
    const byId = new Map(files.map((file) => [file.id, file]))
    const resultUrls = fileIds.flatMap((id) => {
      const file = byId.get(id)
      return file
        ? [{ fileId: id, mimeType: file.mimeType, url: buildSignedPath('/api/files/raw', file.objectKey) }]
        : []
    })
    res.ok({ ...task, resultUrls })
  }),
)

aiGenerateRouter.get(
  '/ai/tasks',
  requireAuth('artist', 'customer', 'guest'),
  asyncHandler(async (req, res) => {
    const { page, pageSize } = listSchema.parse(req.query)
    const where = { userId: req.auth!.uid }
    const [items, total] = await Promise.all([
      getPrisma().aiGenerationTask.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      getPrisma().aiGenerationTask.count({ where }),
    ])
    res.ok({ items, total, page, pageSize })
  }),
)
