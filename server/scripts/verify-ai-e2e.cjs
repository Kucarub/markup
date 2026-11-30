/** AI-E-04：API 层端到端冒烟；不创建用户，使用 VERIFY_AI_TOKEN 对应的现有账号。 */
require('dotenv').config()
const { PrismaClient } = require('@prisma/client')

const prisma = new PrismaClient()
const base = process.env.VERIFY_BASE || 'http://127.0.0.1:3100'
const token = process.env.VERIFY_AI_TOKEN
const scene = process.env.VERIFY_AI_SCENE || 'tpo_reasoning'
const idempotencyKey =
  process.env.VERIFY_AI_IDEMPOTENCY_KEY || `ai-e2e-${Date.now()}`
const timeoutMs = Number(process.env.VERIFY_AI_TIMEOUT_MS || 180000)

if (!token) {
  console.error('FAIL 缺少 VERIFY_AI_TOKEN')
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
  const input =
    scene === 'tpo_reasoning'
      ? { time: '晚上', place: '影楼', occasion: '约会' }
      : { name: '测试客户', style: '自然光' }

  const first = await api('POST', '/api/ai/generate', {
    scene,
    input,
    idempotencyKey,
  })
  const second = await api('POST', '/api/ai/generate', {
    scene,
    input,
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
  console.log(`PASS task succeeded step=${task.step} latencyMs=${task.latencyMs}`)

  const resultIds = Array.isArray(task.resultFileIds) ? task.resultFileIds : []
  if (resultIds.length === 0) throw new Error('任务成功但没有产物 fileId')
  const files = await prisma.fileObject.findMany({ where: { id: { in: resultIds } } })
  const expectedScene = scene === 'brochure_pdf' ? 'ai_pdf' : 'ai_output'
  if (!files.some((file) => file.scene === expectedScene)) {
    throw new Error(`产物 scene 不符合预期：期望 ${expectedScene}`)
  }
  console.log(`PASS artifact scene=${expectedScene} files=${files.length}`)

  const usage = await prisma.aiUsageLog.count({ where: { taskId: String(task.id) } })
  if (usage < 1) throw new Error('未写入 ai_usage_log')
  console.log(`PASS usage_logs=${usage}`)
}

main()
  .then(() => console.log('AI E2E SMOKE PASSED'))
  .catch((error) => {
    console.error(`FAIL ${error.message}`)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
