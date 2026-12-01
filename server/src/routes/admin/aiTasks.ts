import { Router } from 'express'
import { z } from 'zod'
import { getPrisma } from '../../lib/prisma'
import { ADMIN_ALL, requireAdminRole } from '../../middlewares/adminRole'
import { requireAuth } from '../../middlewares/auth'
import { GENERATION_SCENES } from '../../services/ai/templates'
import { buildSignedPath } from '../../services/storage'
import { asyncHandler } from '../../utils/asyncHandler'
import { AppError } from '../../utils/errors'

export const adminAiTasksRouter = Router()

const listSchema = z.object({
  userId: z.coerce.number().int().positive().optional(),
  scene: z.enum(GENERATION_SCENES).optional(),
  status: z.enum(['queued', 'running', 'succeeded', 'failed']).optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20),
})

const taskSelect = {
  id: true,
  userId: true,
  scene: true,
  provider: true,
  model: true,
  templateVersion: true,
  idempotencyKey: true,
  inputSnapshot: true,
  status: true,
  step: true,
  resultFileIds: true,
  tokens: true,
  latencyMs: true,
  error: true,
  traceId: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { id: true, nickname: true } },
} as const

function parseFileIds(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is number => typeof item === 'number')
}

async function withResultUrls<T extends { resultFileIds: unknown }>(task: T) {
  const fileIds = parseFileIds(task.resultFileIds)
  if (fileIds.length === 0) return { ...task, aiGenerated: true, resultUrls: [] }
  const files = await getPrisma().fileObject.findMany({
    where: { id: { in: fileIds } },
    select: { id: true, objectKey: true, mimeType: true },
  })
  const byId = new Map(files.map((file) => [file.id, file]))
  return {
    ...task,
    aiGenerated: true,
    resultUrls: fileIds.flatMap((id) => {
      const file = byId.get(id)
      if (!file) return []
      return [
        {
          fileId: id,
          mimeType: file.mimeType,
          url: buildSignedPath('/api/files/raw', file.objectKey),
        },
      ]
    }),
  }
}

adminAiTasksRouter.get(
  '/admin/ai/tasks',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const query = listSchema.parse(req.query)
    const where = {
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.scene ? { scene: query.scene } : {}),
      ...(query.status ? { status: query.status } : {}),
    }
    const prisma = getPrisma()
    const [rows, total] = await Promise.all([
      prisma.aiGenerationTask.findMany({
        where,
        select: taskSelect,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.aiGenerationTask.count({ where }),
    ])
    const items = await Promise.all(rows.map(withResultUrls))
    res.ok({ items, total, page: query.page, pageSize: query.pageSize })
  }),
)

adminAiTasksRouter.get(
  '/admin/ai/tasks/:id',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id)
    const task = await getPrisma().aiGenerationTask.findUnique({
      where: { id },
      select: taskSelect,
    })
    if (!task) throw AppError.notFound('生成任务不存在')
    res.ok(await withResultUrls(task))
  }),
)
