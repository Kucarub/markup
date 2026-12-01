import { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { getPrisma } from '../../lib/prisma'
import { ADMIN_ALL, ADMIN_MANAGE, requireAdminRole } from '../../middlewares/adminRole'
import { requireAuth } from '../../middlewares/auth'
import { resolvePrePrompt } from '../../services/ai/prePrompt'
import { GENERATION_SCENES } from '../../services/ai/templates'
import { buildSignedPath } from '../../services/storage'
import { asyncHandler } from '../../utils/asyncHandler'
import { AppError } from '../../utils/errors'

export const adminAiTemplatesRouter = Router()

const listSchema = z.object({
  scene: z.enum(GENERATION_SCENES).optional(),
  enabled: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20),
})

const createSchema = z.object({
  code: z.string().trim().min(1).max(64),
  scene: z.enum(GENERATION_SCENES),
  name: z.string().trim().min(1).max(64),
  prePrompt: z.string().trim().max(12000).optional(),
  prompt: z.string().trim().min(1).max(8000),
  referenceFileIds: z.array(z.number().int().positive()).max(4).default([]),
  enabled: z.boolean().default(false),
})

const updateSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  prePrompt: z.string().trim().max(12000).optional(),
  prompt: z.string().trim().min(1).max(8000).optional(),
  referenceFileIds: z.array(z.number().int().positive()).max(4).optional(),
})

async function audit(
  req: Express.Request,
  targetId: number,
  action: string,
  reason: string,
): Promise<void> {
  await getPrisma().auditLog.create({
    data: {
      targetType: 'ai_template',
      targetId,
      action,
      reason,
      operatorId: req.auth!.uid,
    },
  })
}

const guards = [requireAuth('admin'), requireAdminRole(...ADMIN_ALL)] as const
const manageGuards = [requireAuth('admin'), requireAdminRole(...ADMIN_MANAGE)] as const

adminAiTemplatesRouter.get(
  '/admin/ai/templates',
  ...guards,
  asyncHandler(async (req, res) => {
    const query = listSchema.parse(req.query)
    const where: Prisma.AiTemplateWhereInput = {}
    if (query.scene) where.scene = query.scene
    if (query.enabled) where.enabled = query.enabled === 'true'

    const [items, total] = await Promise.all([
      getPrisma().aiTemplate.findMany({
        where,
        orderBy: [{ scene: 'asc' }, { code: 'asc' }, { version: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      getPrisma().aiTemplate.count({ where }),
    ])
    res.ok({ items, total, page: query.page, pageSize: query.pageSize })
  }),
)

adminAiTemplatesRouter.get(
  '/admin/ai/reference-files',
  ...guards,
  asyncHandler(async (_req, res) => {
    const rows = await getPrisma().fileObject.findMany({
      where: {
        scene: { in: ['ai_reference', 'ai_input', 'ai_output'] },
        status: 'uploaded',
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    res.ok(
      rows.map((row) => ({
        id: row.id,
        scene: row.scene,
        mimeType: row.mimeType,
        size: row.size,
        url: buildSignedPath('/api/files/raw', row.objectKey),
      })),
    )
  }),
)

adminAiTemplatesRouter.post(
  '/admin/ai/templates',
  ...manageGuards,
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body)
    const prisma = getPrisma()
    const latest = await prisma.aiTemplate.findFirst({
      where: { code: input.code },
      orderBy: { version: 'desc' },
    })
    const version = (latest?.version ?? 0) + 1

    const template = await prisma.$transaction(async (tx) => {
      if (input.enabled) {
        await tx.aiTemplate.updateMany({
          where: { scene: input.scene, enabled: true },
          data: { enabled: false },
        })
      }
      return tx.aiTemplate.create({
        data: {
          code: input.code,
          scene: input.scene,
          name: input.name,
          version,
          prePrompt: resolvePrePrompt(input.prePrompt),
          prompt: input.prompt,
          referenceFileIds: input.referenceFileIds,
          enabled: input.enabled,
        },
      })
    })
    await audit(req, template.id, 'create', `新建模板 ${template.code}@${template.version}`)
    res.ok(template)
  }),
)

adminAiTemplatesRouter.put(
  '/admin/ai/templates/:id',
  ...manageGuards,
  asyncHandler(async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id)
    const input = updateSchema.parse(req.body)
    const prisma = getPrisma()
    const current = await prisma.aiTemplate.findUnique({ where: { id } })
    if (!current) throw AppError.notFound('模板不存在')

    const latest = await prisma.aiTemplate.findFirst({
      where: { code: current.code },
      orderBy: { version: 'desc' },
    })
    const template = await prisma.aiTemplate.create({
      data: {
        code: current.code,
        scene: current.scene,
        name: input.name ?? current.name,
        version: (latest?.version ?? current.version) + 1,
        prePrompt: resolvePrePrompt(input.prePrompt ?? current.prePrompt),
        prompt: input.prompt ?? current.prompt,
        referenceFileIds: (input.referenceFileIds ?? current.referenceFileIds) as Prisma.InputJsonValue,
        // 编辑不自动启用新版本，避免历史任务不可复现；需管理员显式启用。
        enabled: false,
      },
    })
    await audit(req, template.id, 'update', `更新模板，生成版本 ${template.code}@${template.version}`)
    res.ok(template)
  }),
)

adminAiTemplatesRouter.post(
  '/admin/ai/templates/:id/enable',
  ...manageGuards,
  asyncHandler(async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id)
    const prisma = getPrisma()
    const current = await prisma.aiTemplate.findUnique({ where: { id } })
    if (!current) throw AppError.notFound('模板不存在')

    await prisma.$transaction([
      prisma.aiTemplate.updateMany({
        where: { scene: current.scene, enabled: true },
        data: { enabled: false },
      }),
      prisma.aiTemplate.update({ where: { id }, data: { enabled: true } }),
    ])
    await audit(req, id, 'enable', `启用模板 ${current.code}@${current.version}`)
    res.ok({ id, enabled: true })
  }),
)

adminAiTemplatesRouter.post(
  '/admin/ai/templates/:id/disable',
  ...manageGuards,
  asyncHandler(async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id)
    const current = await getPrisma().aiTemplate.findUnique({ where: { id } })
    if (!current) throw AppError.notFound('模板不存在')
    await getPrisma().aiTemplate.update({ where: { id }, data: { enabled: false } })
    await audit(req, id, 'disable', `停用模板 ${current.code}@${current.version}`)
    res.ok({ id, enabled: false })
  }),
)
