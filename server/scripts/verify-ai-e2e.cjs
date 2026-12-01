/** BR-E-03：A4 主链路端到端冒烟；不创建用户，使用 VERIFY_AI_TOKEN 对应的现有账号。 */
require('dotenv').config()
const { PrismaClient } = require('@prisma/client')

const prisma = new PrismaClient()
const base = process.env.VERIFY_BASE || 'http://127.0.0.1:3100'
const token = process.env.VERIFY_AI_TOKEN
const scene = 'brochure_a4'
const artistId = Number(process.env.VERIFY_AI_ARTIST_ID || 1)
const idempotencyKey =
  process.env.VERIFY_AI_IDEMPOTENCY_KEY || `a4-e2e-${Date.now()}`
const timeoutMs = Number(process.env.VERIFY_AI_TIMEOUT_MS || 180000)

if (!token) {
  console.error('FAIL 缺少 VERIFY_AI_TOKEN')
  process.exit(1)
}
if (process.env.VERIFY_AI_SCENE && process.env.VERIFY_AI_SCENE !== scene) {
  console.error(`FAIL 本期只支持 scene=${scene}，收到 ${process.env.VERIFY_AI_SCENE}`)
  process.exit(1)
}
if (!Number.isInteger(artistId) || artistId <= 0) {
  console.error('FAIL VERIFY_AI_ARTIST_ID 必须为正整数')
  process.exit(1)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function api(method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = await response.json().catch(() => ({}))
  if (payload.code !== 0) {
    throw new Error(`${method} ${path} -> HTTP ${response.status} ${payload.message}`)
  }
  return payload.data
}

async function main() {
  const first = await api('POST', '/api/ai/generate', {
    scene,
    input: { artistId },
    idempotencyKey,
  })
  const second = await api('POST', '/api/ai/generate', {
    scene,
    input: { artistId },
    idempotencyKey,
  })
  if (first.id !== second.id) throw new Error('幂等失败：重复提交返回了不同 taskId')
  console.log(`PASS idempotency taskId=${first.id}`)

  const deadline = Date.now() + timeoutMs
  let task = first
  while (task.status !== 'succeeded' && task.status !== 'failed' && Date.now() < deadline) {
    await sleep(2000)
    task = await api('GET', `/api/ai/tasks/${task.id}`)
  }
  if (task.status !== 'succeeded') {
    throw new Error(`任务未成功：status=${task.status} error=${task.error || ''}`)
  }
  console.log(`PASS task succeeded step=${task.step} provider=${task.provider || ''} model=${task.model || ''}`)

  const resultIds = Array.isArray(task.resultFileIds) ? task.resultFileIds : []
  const files = await prisma.fileObject.findMany({ where: { id: { in: resultIds } } })
  if (!files.some((file) => file.scene === 'ai_pdf' && file.mimeType === 'application/pdf')) {
    throw new Error('缺少 scene=ai_pdf 的 PDF 产物')
  }
  if (!files.some((file) => file.scene === 'ai_html' && file.mimeType === 'text/html')) {
    throw new Error('缺少 scene=ai_html 的 HTML 快照')
  }
  const legacyImages = files.filter(
    (file) => file.scene === 'ai_output' || (file.mimeType || '').startsWith('image/'),
  )
  if (legacyImages.length > 0) {
    throw new Error(`A4 主链路不应产出 AI 图片：${legacyImages.map((file) => file.id).join(',')}`)
  }
  console.log(`PASS artifacts pdf+html files=${files.length}`)

  const usageRows = await prisma.aiUsageLog.findMany({
    where: { taskId: String(task.id) },
  })
  if (usageRows.length < 1) throw new Error('未写入 ai_usage_log')
  const totalTokens = usageRows.reduce((sum, row) => sum + (row.totalTokens || 0), 0)
  if (totalTokens <= 0) throw new Error('ai_usage_log 的 totalTokens 为 0')
  console.log(`PASS usage_logs=${usageRows.length} tokens=${totalTokens}`)
}

main()
  .then(() => console.log('A4 E2E SMOKE PASSED'))
  .catch((error) => {
    console.error(`FAIL ${error.message}`)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
