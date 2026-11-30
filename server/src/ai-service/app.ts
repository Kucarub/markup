import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { corsOrigins } from '../config/env'
import { errorHandler, notFoundHandler } from '../middlewares/errorHandler'
import { requestLogger } from '../middlewares/requestLogger'
import { attachResponse } from '../middlewares/response'
import { aiServiceRouter } from '../routes/aiService'

/** AI 编排服务独立 Express app：健康检查公开，业务接口走内部 token。 */
export function createAiServiceApp() {
  const app = express()

  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
  app.use(cors({ origin: corsOrigins, exposedHeaders: ['x-request-id'] }))

  app.use(attachResponse)
  app.use(express.json({ limit: '2mb' }))
  app.use(express.urlencoded({ extended: true }))
  app.use(requestLogger)

  app.get('/healthz', (_req, res) => {
    res.ok({ status: 'ok' })
  })

  app.use('/api', aiServiceRouter)
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
