import { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { env } from '../../config/env'
import { getPrisma } from '../../lib/prisma'
import { ADMIN_ALL, ADMIN_MANAGE, requireAdminRole } from '../../middlewares/adminRole'
import { requireAuth } from '../../middlewares/auth'
import { getAiRuntimeConfig } from '../../services/ai'
import { storeAiHtml, storeAiPdf } from '../../services/ai/artifacts'
import { parseBrochureOutput } from '../../services/ai/brochureOutput'
import { sanitizeBrochureHtml } from '../../services/ai/htmlSanitizer'
import { buildImageManifest } from '../../services/ai/imageManifest'
import { resolvePrePrompt } from '../../services/ai/prePrompt'
import { loadArtistProfileSnapshot } from '../../services/ai/profileSnapshot'
import { buildBrochureMessages } from '../../services/ai/promptAssembly'
import { getTextProvider } from '../../services/ai/providers'
import {
  GENERATION_SCENES,
  resolveTemplateById,
  type GenerationScene,
} from '../../services/ai/templates'
import { renderA4Pdf } from '../../scripts/renderPdf'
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

const defaultDataQuerySchema = z.object({
  scene: z.enum(GENERATION_SCENES).default('brochure_a4'),
})

const defaultDataSchema = z.object({
  scene: z.enum(GENERATION_SCENES),
  data: z.record(z.unknown()),
})

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

async function ensureDefaultData(scene: GenerationScene, userId: number) {
  const prisma = getPrisma()
  const existing = await prisma.aiTemplateDefaultData.findUnique({ where: { scene } })
  if (existing) return existing

  const firstArtist = await prisma.artist.findFirst({
    where: { status: 'approved' },
    orderBy: { id: 'asc' },
    select: { id: true },
  })
  return prisma.aiTemplateDefaultData.create({
    data: {
      scene,
      data: firstArtist ? { artistId: firstArtist.id } : {},
      updatedBy: userId,
    },
  })
}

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

adminAiTemplatesRouter.get(
  '/admin/ai/templates/default-data',
  ...guards,
  asyncHandler(async (req, res) => {
    const query = defaultDataQuerySchema.parse(req.query)
    const row = await ensureDefaultData(query.scene, req.auth!.uid)
    res.ok({
      scene: row.scene,
      data: asRecord(row.data),
      updatedAt: row.updatedAt,
    })
  }),
)

adminAiTemplatesRouter.put(
  '/admin/ai/templates/default-data',
  ...manageGuards,
  asyncHandler(async (req, res) => {
    const input = defaultDataSchema.parse(req.body)
    const prisma = getPrisma()
    const row = await prisma.aiTemplateDefaultData.upsert({
      where: { scene: input.scene },
      create: {
        scene: input.scene,
        data: input.data as Prisma.InputJsonValue,
        updatedBy: req.auth!.uid,
      },
      update: {
        data: input.data as Prisma.InputJsonValue,
        updatedBy: req.auth!.uid,
      },
    })
    await audit(req, 0, 'update_default', `更新 ${input.scene} 模板测试默认数据`)
    res.ok({ scene: row.scene, data: asRecord(row.data), updatedAt: row.updatedAt })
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
  '/admin/ai/templates/:id/test',
  ...manageGuards,
  asyncHandler(async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id)
    const prisma = getPrisma()
    const template = await prisma.aiTemplate.findUnique({ where: { id } })
    if (!template) throw AppError.notFound('模板不存在')
    if (template.scene !== 'brochure_a4') {
      throw AppError.badRequest('当前仅支持 A4 宣传册模板测试')
    }

    const defaultRow = await ensureDefaultData('brochure_a4', req.auth!.uid)
    const input = asRecord(defaultRow.data)
    const artistId = Number(input.artistId)
    if (!Number.isInteger(artistId) || artistId <= 0) {
      throw AppError.badRequest('默认数据缺少有效的 artistId，请先在「默认数据编辑」中填写')
    }
    const [profile, imageManifest] = await Promise.all([
      loadArtistProfileSnapshot({ artistId }),
      buildImageManifest({ artistId }),
    ])
    if (imageManifest.length === 0) {
      throw AppError.badRequest('默认数据对应的化妆师没有已上线作品图')
    }

    const runtime = await getAiRuntimeConfig('deepseek')
    if (!runtime.apiKey) {
      throw AppError.badRequest('未配置 DeepSeek 密钥，无法测试生成')
    }

    const resolved = await resolveTemplateById(id, input)
    const provider = getTextProvider('deepseek')
    const messages = await buildBrochureMessages({
      prePrompt: resolved.prePrompt,
      stylePrompt: resolved.prompt,
      profile,
      imageManifest,
      referenceFileIds: resolved.referenceFileIds,
      supportsVision: provider.supportsVision,
    })
    const started = Date.now()
    const result = await provider.chat({
      messages,
      jsonMode: true,
      maxTokens: 4096,
    })
    const output = parseBrochureOutput(
      result.content,
      imageManifest.map((item) => item.fileId),
    )
    const safeHtml = sanitizeBrochureHtml({
      html: output.html,
      imageManifest,
      crops: output.crops,
    })
    const pdf = await renderA4Pdf({
      html: safeHtml,
      pageTitle: output.pageTitle,
      baseUrl: `http://127.0.0.1:${env.PORT}`,
      label: 'AI 辅助排版 · 模板测试',
    })
    const [pdfFile, htmlFile] = await Promise.all([
      storeAiPdf(pdf, null),
      storeAiHtml(safeHtml, null),
    ])

    await audit(req, id, 'test', `测试生成模板 ${resolved.templateVersion}`)
    res.ok({
      templateId: id,
      templateVersion: resolved.templateVersion,
      pageTitle: output.pageTitle,
      warnings: output.warnings,
      model: result.model,
      tokens: result.usage,
      latencyMs: Date.now() - started,
      pdf: {
        fileId: pdfFile.id,
        url: buildSignedPath('/api/files/raw', pdfFile.objectKey),
      },
      html: {
        fileId: htmlFile.id,
        url: buildSignedPath('/api/files/raw', htmlFile.objectKey),
      },
    })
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

adminAiTemplatesRouter.delete(
  '/admin/ai/templates/:id',
  ...manageGuards,
  asyncHandler(async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id)
    const current = await getPrisma().aiTemplate.findUnique({ where: { id } })
    if (!current) throw AppError.notFound('模板不存在')
    if (current.enabled) {
      throw AppError.badRequest('启用中的模板不能删除，请先停用')
    }
    await getPrisma().aiTemplate.delete({ where: { id } })
    await audit(req, id, 'delete', `删除模板 ${current.code}@${current.version}`)
    res.ok({ id })
  }),
)
