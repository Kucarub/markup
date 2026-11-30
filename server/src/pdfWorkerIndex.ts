import { closeGenerationWorker, startGenerationWorker } from './workers/generation'

startGenerationWorker()
console.info('[pdf-worker] generation worker started')

async function shutdown(signal: string): Promise<void> {
  console.info(`[pdf-worker] 收到 ${signal}，正在退出...`)
  await closeGenerationWorker()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
