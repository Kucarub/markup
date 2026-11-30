import { createAiServiceApp } from './ai-service/app'
import { env } from './config/env'

const app = createAiServiceApp()

const server = app.listen(env.AI_SERVICE_PORT, '0.0.0.0', () => {
  console.info(
    `[ai-service] listening on http://127.0.0.1:${env.AI_SERVICE_PORT} (${env.NODE_ENV})`,
  )
})

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EACCES' || error.code === 'EADDRINUSE') {
    console.error(
      `[ai-service] 无法监听端口 ${env.AI_SERVICE_PORT}（${error.code}）：请在 .env 中修改 AI_SERVICE_PORT`,
    )
  } else {
    console.error('[ai-service] 启动监听失败', error)
  }
  process.exit(1)
})

async function shutdown(signal: string) {
  console.info(`[ai-service] 收到 ${signal}，正在退出...`)
  server.close(() => process.exit(0))
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
