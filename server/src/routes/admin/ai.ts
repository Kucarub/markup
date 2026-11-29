import { Router } from 'express'
import { z } from 'zod'
import { getPrisma } from '../../lib/prisma'
import { ADMIN_ALL, ADMIN_MANAGE, requireAdminRole } from '../../middlewares/adminRole'
import { requireAuth } from '../../middlewares/auth'
import { deepSeekChat, getAiPublicConfig, updateAiConfig } from '../../services/ai'
import { asyncHandler } from '../../utils/asyncHandler'

/** 后台 AI 配置：读写运行时配置，密钥只回显掩码，写操作留审计日志。 */
export const adminAiRouter = Router()

const configSchema = z.object({
  model: z.string().trim().min(1, '模型不能为空').max(64).optional(),
  baseURL: z.string().trim().url('Base URL 不合法').max(255).optional(),
  apiKey: z.string().trim().max(512).optional(),
})

const testSchema = z.object({
  prompt: z.string().trim().max(200).optional(),
})

adminAiRouter.get(
  '/admin/ai/config',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (_req, res) => {
    res.ok(await getAiPublicConfig())
  }),
)

adminAiRouter.put(
  '/admin/ai/config',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_MANAGE),
  asyncHandler(async (req, res) => {
    const input = configSchema.parse(req.body)
    const config = await updateAiConfig(input)

    const changes: string[] = []
    if (input.model !== undefined) changes.push('模型')
    if (input.baseURL !== undefined) changes.push('Base URL')
    if (input.apiKey !== undefined) changes.push(input.apiKey ? 'API Key' : '清空 API Key')
    await getPrisma().auditLog.create({
      data: {
        targetType: 'ai_config',
        targetId: 1,
        action: 'update',
        reason: `更新 AI 配置：${changes.join('、') || '无变更'}`,
        operatorId: req.auth!.uid,
      },
    })

    res.ok(config)
  }),
)

adminAiRouter.post(
  '/admin/ai/test',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_MANAGE),
  asyncHandler(async (req, res) => {
    const { prompt } = testSchema.parse(req.body || {})
    const result = await deepSeekChat({
      scene: 'chat',
      messages: [{ role: 'user', content: prompt || '请只回复 OK，用于测试连接。' }],
      maxTokens: 64,
    })

    res.ok({
      ok: true,
      model: result.model,
      latencyMs: result.latencyMs,
      preview: result.content.slice(0, 120),
    })
  }),
)
