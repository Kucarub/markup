/** 日志留存清理：默认保留 180 天（≥6 个月），只清理审计日志与 AI 用量日志。 */
const { PrismaClient } = require('@prisma/client')

const days = Math.max(180, Number(process.env.RETENTION_DAYS || 180))
const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
const prisma = new PrismaClient()

async function main() {
  const [usage, audit] = await Promise.all([
    prisma.aiUsageLog.deleteMany({ where: { createdAt: { lt: cutoff } } }),
    prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } }),
  ])
  console.info(
    `[retention] cutoff=${cutoff.toISOString()} ai_usage_log=${usage.count} audit_log=${audit.count}`,
  )
}

main()
  .catch((error) => {
    console.error('[retention] failed', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
