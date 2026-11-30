import { Router } from 'express'
import { requireInternalToken } from '../middlewares/internalToken'
import { asyncHandler } from '../utils/asyncHandler'

export const aiServiceRouter = Router()

// 所有 AI 编排接口只允许服务间调用；公开健康检查在独立 app 根路径提供。
aiServiceRouter.use(requireInternalToken)

aiServiceRouter.get(
  '/ai/service/health',
  asyncHandler(async (_req, res) => {
    res.ok({ status: 'ok' })
  }),
)
