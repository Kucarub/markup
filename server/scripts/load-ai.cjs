/** AI-E-05：主 API 轻量并发压测；默认只打任务列表 GET，不触发付费模型调用。 */
require('dotenv').config()

const base = process.env.LOAD_BASE || 'http://127.0.0.1:3100'
const token = process.env.LOAD_TOKEN
const path = process.env.LOAD_PATH || '/api/ai/tasks?page=1&pageSize=20'
const requests = Math.max(1, Number(process.env.LOAD_REQUESTS || 50))
const concurrency = Math.max(1, Number(process.env.LOAD_CONCURRENCY || 10))

if (!token) {
  console.error('FAIL 缺少 LOAD_TOKEN')
  process.exit(1)
}

async function once(index) {
  const started = performance.now()
  try {
    const response = await fetch(`${base}${path}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30000),
    })
    const payload = await response.json().catch(() => ({}))
    return {
      index,
      status: response.status,
      ok: response.ok && payload.code === 0,
      latencyMs: performance.now() - started,
    }
  } catch (error) {
    return {
      index,
      status: 0,
      ok: false,
      latencyMs: performance.now() - started,
      error: error.message,
    }
  }
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]
}

async function main() {
  const results = []
  let cursor = 0
  async function worker() {
    while (cursor < requests) {
      const index = cursor++
      results.push(await once(index))
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))

  const latencies = results.map((item) => item.latencyMs)
  const success = results.filter((item) => item.ok).length
  console.info(
    JSON.stringify(
      {
        path,
        requests,
        concurrency,
        success,
        failed: requests - success,
        p50Ms: Math.round(percentile(latencies, 50)),
        p95Ms: Math.round(percentile(latencies, 95)),
        maxMs: Math.round(Math.max(...latencies)),
      },
      null,
      2,
    ),
  )
  if (success / requests < 0.95) process.exitCode = 1
}

main().catch((error) => {
  console.error('FAIL', error)
  process.exitCode = 1
})
