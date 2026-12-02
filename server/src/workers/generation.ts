import { Queue, Worker, type Job } from 'bullmq'
import { env } from '../config/env'
import { getPrisma } from '../lib/prisma'
import { redis } from '../lib/redis'
import { getAiRuntimeConfig } from '../services/ai'
import { storeAiHtml, storeAiPdf } from '../services/ai/artifacts'
import { parseBrochureOutput } from '../services/ai/brochureOutput'
import { sanitizeBrochureHtml } from '../services/ai/htmlSanitizer'
import type { ImageManifestItem } from '../services/ai/imageManifest'
import { buildBrochureMessages } from '../services/ai/promptAssembly'
import { getTextProvider } from '../services/ai/providers'
import type { ArtistProfileSnapshot } from '../services/ai/profileSnapshot'
import type { BrochureProvider, GenerationScene } from '../services/ai/templates'
import { renderA4Pdf } from '../scripts/renderPdf'

export const GENERATION_QUEUE = 'ai-generation'
export const GENERATION_DEAD_QUEUE = 'ai-generation-dead'

export interface GenerationJobData {
  taskId: number
  userId: number
  scene: GenerationScene
  templateVersion: string
  provider?: BrochureProvider
  prompt: string
  remark?: string
  referenceFileIds: Array<string | number>
  prePrompt?: string
  profile?: ArtistProfileSnapshot
  imageManifest?: ImageManifestItem[]
  traceId?: string
}

export const generationQueue = new Queue<GenerationJobData>(GENERATION_QUEUE, {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: 100,
    removeOnFail: 50,
  },
})

const deadQueue = new Queue(GENERATION_DEAD_QUEUE, { connection: redis })

let worker: Worker<GenerationJobData> | null = null

export async function enqueueGeneration(data: GenerationJobData): Promise<void> {
  await generationQueue.add('generate', data, {
    jobId: `ai-task-${data.taskId}`,
  })
}

interface TextUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

async function recordUsage(input: {
  userId: number
  scene: GenerationScene
  model: string
  taskId: number
  templateVersion: string
  usage: TextUsage
  latencyMs: number
  status: 'success' | 'failed'
  error?: string
}): Promise<void> {
  await getPrisma().aiUsageLog.create({
    data: {
      userId: input.userId,
      scene: input.scene,
      model: input.model.slice(0, 64),
      taskId: String(input.taskId),
      templateVersion: input.templateVersion.slice(0, 64),
      promptTokens: input.usage.promptTokens,
      completionTokens: input.usage.completionTokens,
      totalTokens: input.usage.totalTokens,
      latencyMs: input.latencyMs,
      status: input.status,
      error: input.error?.slice(0, 255),
    },
  })
}

/** A4 宣传册主链路：文本模型排版 HTML → 白名单清洗 → 单页 PDF → 落库。 */
export async function processA4Generation(
  data: GenerationJobData,
  prisma: ReturnType<typeof getPrisma>,
  started: number,
): Promise<void> {
  if (!data.profile || !data.imageManifest) {
    throw new Error('A4 生成任务缺少资料快照或图片清单')
  }

  const providerName = data.provider ?? 'deepseek'
  if (providerName === 'deepseek' && data.referenceFileIds.length > 0) {
    throw new Error('模板使用 DeepSeek 且配置了参考图：请改用智谱视觉模型或清空参考图')
  }
  const runtime = await getAiRuntimeConfig(providerName)
  if (!runtime.apiKey) {
    throw new Error(
      `未配置 ${providerName === 'zhipu' ? '智谱视觉模型' : 'DeepSeek'} 密钥，请在后台「AI 模型配置」中配置`,
    )
  }

  await prisma.aiGenerationTask.update({
    where: { id: data.taskId },
    data: {
      status: 'running',
      step: 'html',
      error: null,
      provider: providerName,
      model: runtime.model,
    },
  })

  const provider = getTextProvider(providerName)
  const messages = await buildBrochureMessages({
    prePrompt: data.prePrompt ?? '',
    stylePrompt: data.prompt,
    remark: data.remark,
    profile: data.profile,
    imageManifest: data.imageManifest,
    referenceFileIds: data.referenceFileIds,
    supportsVision: provider.supportsVision,
  })
  const result = await provider.chat({
    messages,
    jsonMode: true,
    maxTokens: 4096,
  })
  const output = parseBrochureOutput(
    result.content,
    data.imageManifest.map((item) => item.fileId),
  )
  const safeHtml = sanitizeBrochureHtml({
    html: output.html,
    imageManifest: data.imageManifest,
    crops: output.crops,
  })

  await recordUsage({
    userId: data.userId,
    scene: data.scene,
    model: result.model,
    taskId: data.taskId,
    templateVersion: data.templateVersion,
    usage: result.usage,
    latencyMs: result.latencyMs,
    status: 'success',
  })

  await prisma.aiGenerationTask.update({
    where: { id: data.taskId },
    data: { step: 'pdf', tokens: result.usage.totalTokens },
  })

  const pdf = await renderA4Pdf({
    html: safeHtml,
    pageTitle: output.pageTitle,
    baseUrl: `http://127.0.0.1:${env.PORT}`,
    label: 'AI 辅助排版',
  })
  const pdfFile = await storeAiPdf(pdf, data.userId)
  const htmlFile = await storeAiHtml(safeHtml, data.userId)

  await prisma.aiGenerationTask.update({
    where: { id: data.taskId },
    data: {
      status: 'succeeded',
      step: 'done',
      resultFileIds: [pdfFile.id, htmlFile.id],
      tokens: result.usage.totalTokens,
      latencyMs: Date.now() - started,
      error: null,
    },
  })
}

async function processGeneration(job: Job<GenerationJobData>): Promise<void> {
  const data = job.data
  const prisma = getPrisma()
  const task = await prisma.aiGenerationTask.findUnique({ where: { id: data.taskId } })
  if (!task || task.status === 'succeeded') return

  const started = Date.now()
  try {
    await processA4Generation(data, prisma, started)
  } catch (error) {
    await prisma.aiGenerationTask.update({
      where: { id: data.taskId },
      data: { error: (error as Error).message.slice(0, 1000) },
    })
    throw error
  }
}

export function startGenerationWorker(): Worker<GenerationJobData> {
  if (worker) return worker
  worker = new Worker<GenerationJobData>(GENERATION_QUEUE, processGeneration, {
    connection: redis,
    concurrency: 2,
  })

  worker.on('failed', async (job, error) => {
    if (!job) return
    const attempts = job.opts.attempts ?? 1
    if (job.attemptsMade < attempts) return
    const data = job.data
    await getPrisma().aiGenerationTask.update({
      where: { id: data.taskId },
      data: {
        status: 'failed',
        error: error.message.slice(0, 1000),
        latencyMs: Date.now() - (job.timestamp ?? Date.now()),
      },
    })
    await deadQueue.add('dead-letter', {
      taskId: data.taskId,
      traceId: data.traceId,
      error: error.message.slice(0, 500),
      failedAt: new Date().toISOString(),
    })
  })

  return worker
}

export async function closeGenerationWorker(): Promise<void> {
  await worker?.close()
  worker = null
}
