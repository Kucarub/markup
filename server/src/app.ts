import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { corsOrigins, isProd } from './config/env'
import { mockRouter } from './docs/mock'
import { docsRouter } from './docs/router'
import { errorHandler, notFoundHandler } from './middlewares/errorHandler'
import { requestLogger } from './middlewares/requestLogger'
import { attachResponse } from './middlewares/response'
import { apiRouter } from './routes'

export function createApp() {
  const app = express()

  app.disable('x-powered-by')
  // 生产部署在 Nginx 之后：信任一层代理，才能用 X-Forwarded-Proto 还原 https 与客户端 IP
  app.set('trust proxy', 1)
  // 小程序 <image> 拉取 /api/files/raw 时会被默认的 CORP: same-origin 拦截（图片灰块），改为允许跨源读取
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
  app.use(
    cors({
      origin: corsOrigins,
      credentials: true,
      exposedHeaders: ['x-request-id'],
    }),
  )
  // attachResponse 必须早于 body 解析：JSON 解析失败时也要有 res.fail
  app.use(attachResponse)
  // 小程序 wx.request 给 DELETE 也会带 content-type: json 且 body 为 "null"；strict 模式会判为非法 JSON。
  // 放开 strict 后统一把非对象请求体归一成 {}，各路由仍由 zod 校验字段。
  app.use(express.json({ limit: '1mb', strict: false }))
  app.use(express.urlencoded({ extended: true }))
  app.use((req, _res, next) => {
    if (req.body === null || typeof req.body !== 'object') req.body = {}
    next()
  })

  app.use(requestLogger)

  app.use('/api', apiRouter)
  app.use(docsRouter)
  if (!isProd) app.use('/mock', mockRouter)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
