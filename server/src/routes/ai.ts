import { Router } from 'express'
import { z } from 'zod'
import { env } from '../config/env'
import { getPrisma } from '../lib/prisma'
import { requireAuth } from '../middlewares/auth'
import {
  AI_SCENES,
  deepSeekChat,
  getAiPublicConfig,
  type AiScene,
} from '../services/ai'
import { asyncHandler } from '../utils/asyncHandler'

/**
 * 服务端大模型入口：小程序只传场景与提示词，密钥与模型配置全部留在服务端。
 * 调用流水写入 ai_usage_log，便于统计 token 与排查失败。
 */
export const aiRouter = Router()

const SCENE_PROMPTS: Record<AiScene, string> = {
  chat: '你是「兰妆有约」小程序的 AI 助手，请用简洁、友好的中文回答，不知道的内容不要编造。',
  demand_draft:
    '你是妆造需求整理助手。请把用户描述整理为：服务类型、城市、日期、预算、风格、人数、补充说明。信息不足时留空，不要编造。',
  portfolio_copy:
    '你是作品集文案助手。请为化妆师作品生成简洁的标题、简介和风格标签建议，语气专业克制，不要夸大。',
  feedback_summary:
    '你是用户反馈分析助手。请输出：问题分类、摘要、优先级（高/中/低）和处理建议，不要输出无关内容。',
  brochure_a4:
    '你是化妆师 A4 宣传册排版助手。请严格按模板前置提示词输出 JSON，不要输出解释文字。',
}

const chatSchema = z.object({
  scene: z.enum(AI_SCENES).default('chat'),
  prompt: z.string().trim().min(1, '请输入内容').max(2000, '内容不能超过 2000 字'),
  jsonMode: z.boolean().default(false),
  maxTokens: z.coerce.number().int().min(64).max(2048).optional(),
})

/** 后台查看配置状态，不返回密钥 */
aiRouter.get(
  '/ai/status',
  requireAuth('admin'),
  asyncHandler(async (_req, res) => {
    res.ok(await getAiPublicConfig())
  }),
)

/** 小程序端通用调用入口：仅普通用户可用，admin token 不可写入用户流水 */
aiRouter.post(
  '/ai/chat',
  requireAuth('artist', 'customer', 'guest'),
  asyncHandler(async (req, res) => {
    const input = chatSchema.parse(req.body)
    const userId = req.auth!.uid
    const started = Date.now()

    try {
      const result = await deepSeekChat({
        scene: input.scene,
        messages: [
          { role: 'system', content: SCENE_PROMPTS[input.scene] },
          { role: 'user', content: input.prompt },
        ],
        maxTokens: input.maxTokens,
        jsonMode: input.jsonMode,
      })

      await getPrisma().aiUsageLog.create({
        data: {
          userId,
          scene: input.scene,
          model: result.model,
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          totalTokens: result.usage.totalTokens,
          latencyMs: result.latencyMs,
          status: 'success',
        },
      })

      res.ok({ scene: input.scene, ...result })
    } catch (error) {
      await getPrisma()
        .aiUsageLog.create({
          data: {
            userId,
            scene: input.scene,
            model: env.DEEPSEEK_MODEL,
            latencyMs: Date.now() - started,
            status: 'failed',
            error: ((error as Error)?.message || '调用失败').slice(0, 255),
          },
        })
        .catch(() => {})
      throw error
    }
  }),
)
