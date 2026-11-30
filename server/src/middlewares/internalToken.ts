import { timingSafeEqual } from 'node:crypto'
import type { RequestHandler } from 'express'
import { env } from '../config/env'
import { AppError } from '../utils/errors'

function safeEqual(actual: string, expected: string): boolean {
  const actualBuffer = Buffer.from(actual, 'utf8')
  const expectedBuffer = Buffer.from(expected, 'utf8')
  if (actualBuffer.length !== expectedBuffer.length) return false
  return timingSafeEqual(actualBuffer, expectedBuffer)
}

/** AI 编排服务的服务间鉴权；令牌只从环境变量读取，不落库、不进日志。 */
export const requireInternalToken: RequestHandler = (req, _res, next) => {
  const expected = env.AI_SERVICE_TOKEN
  if (!expected) {
    next(AppError.internalError('AI_SERVICE_TOKEN 未配置，内部接口不可用'))
    return
  }

  const token = req.header('x-internal-token')
  if (!token || !safeEqual(token, expected)) {
    next(AppError.unauthorized('内部 token 无效'))
    return
  }
  next()
}
