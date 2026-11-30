import { Queue, Worker, type Job } from 'bullmq'
import { env } from '../config/env'
import { getPrisma } from '../lib/prisma'
import { redis } from '../lib/redis'
import { modelChat, modelImage, type ModelUsage } from '../services/ai/modelClient'
import type { GenerationScene } from '../services/ai/templates'
import {
  buildObjectKey,
  buildSignedPath,
  STORAGE_BUCKET,
  writeObject,
} from '../services/storage'
import { renderBrochurePdf } from '../scripts/renderPdf'

export const GENERATION_QUEUE = 'ai-generation'
export const GENERATION_DEAD_QUEUE = 'ai-generation-dead'

export interface GenerationJobData {
  taskId: number
  userId: number
  scene: GenerationScene
  templateVersion: string
  prompt: string
  referenceFileIds: Array<string | number>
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

async function referenceUrls(ids: Array<string | number>): Promise<string[]> {
  const numericIds = ids.filter((id): id is number => typeof id === 'number')
  if (numericIds.length === 0) return []
  const files = await getPrisma().fileObject.findMany({
    where: { id: { in: numericIds } },
    select: { objectKey: true },
  })
  return files.map((file) => {
    const path = buildSignedPath('/api/files/raw', file.objectKey)
    return `http://127.0.0.1:${env.PORT}${path}`
  })
}

async function recordUsage(input: {
  userId: number
  scene: GenerationScene
  model: string
  taskId: number
  templateVersion: string
  usage: ModelUsage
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

async function storeImage(
  url: string,
  userId: number,
): Promise<number> {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) })
  if (!response.ok) throw new Error(`下载生成图片失败：HTTP ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  const contentType =
    response.headers.get('content-type')?.split(';')[0]?.trim() || 'image/png'
  const ext = contentType.includes('jpeg')
    ? 'jpg'
    : contentType.includes('webp')
      ? 'webp'
      : 'png'
  const objectKey = buildObjectKey('ai_output', ext)
  await writeObject(objectKey, bytes)
  const file = await getPrisma().fileObject.create({
    data: {
      userId,
      scene: 'ai_output',
      bucket: STORAGE_BUCKET,
      objectKey,
      size: bytes.length,
      mimeType: contentType,
      status: 'uploaded',
    },
  })
  return file.id
}

async function storePdf(bytes: Buffer, userId: number): Promise<number> {
  const objectKey = buildObjectKey('ai_pdf', 'pdf')
  await writeObject(objectKey, bytes)
  const file = await getPrisma().fileObject.create({
    data: {
      userId,
      scene: 'ai_pdf',
      bucket: STORAGE_BUCKET,
      objectKey,
      size: bytes.length,
      mimeType: 'application/pdf',
      status: 'uploaded',
    },
  })
  return file.id
}

async function processGeneration(job: Job<GenerationJobData>): Promise<void> {
  const data = job.data
  const prisma = getPrisma()
  const task = await prisma.aiGenerationTask.findUnique({ where: { id: data.taskId } })
  if (!task || task.status === 'succeeded') return

  const started = Date.now()
  await prisma.aiGenerationTask.update({
    where: { id: data.taskId },
    data: { status: 'running', step: 'vision', error: null },
  })

  let tokens = 0
  try {
    const images = await referenceUrls(data.referenceFileIds)
    const vision = await modelChat({
      model: env.AI_MODEL_VISION,
      messages: [
        { role: 'system', content: data.prompt },
        {
          role: 'user',
          content: images.length
            ? [
                { type: 'text', text: '请根据系统要求分析参考图并输出图像生成提示词。' },
                ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
              ]
            : '请根据系统要求输出图像生成提示词。',
        },
      ],
      user: String(data.userId),
      traceId: data.traceId,
    })
    tokens += vision.usage.totalTokens
    await recordUsage({
      userId: data.userId,
      scene: data.scene,
      model: vision.model,
      taskId: data.taskId,
      templateVersion: data.templateVersion,
      usage: vision.usage,
      latencyMs: vision.latencyMs,
      status: 'success',
    })

    await prisma.aiGenerationTask.update({
      where: { id: data.taskId },
      data: { step: 'image', tokens },
    })

    const imageCount = data.scene === 'tpo_reasoning' ? 2 : 1
    const generated = await modelImage({
      model: env.AI_MODEL_IMAGE,
      prompt: vision.content.slice(0, 1000),
      size: '1280x1280',
      n: imageCount,
      responseFormat: 'url',
      referenceImages: images,
      user: String(data.userId),
      traceId: data.traceId,
    })
    tokens += generated.usage.totalTokens
    await recordUsage({
      userId: data.userId,
      scene: data.scene,
      model: generated.model,
      taskId: data.taskId,
      templateVersion: data.templateVersion,
      usage: generated.usage,
      latencyMs: generated.latencyMs,
      status: 'success',
    })

    const fileIds: number[] = []
    for (const item of generated.data) {
      if (item.url) fileIds.push(await storeImage(item.url, data.userId))
    }
    if (fileIds.length === 0) throw new Error('模型服务未返回可下载的图片')

    let resultFileIds = fileIds
    if (data.scene === 'brochure_pdf') {
      await prisma.aiGenerationTask.update({
        where: { id: data.taskId },
        data: { step: 'pdf' },
      })
      const pdf = await renderBrochurePdf({
        title: 'AI 宣传册',
        subtitle: data.templateVersion,
        sections: [{ heading: '生成说明', body: vision.content }],
        imageUrls: generated.data.flatMap((item) => (item.url ? [item.url] : [])),
      })
      const pdfFileId = await storePdf(pdf, data.userId)
      resultFileIds = [pdfFileId, ...fileIds]
    }

    await prisma.aiGenerationTask.update({
      where: { id: data.taskId },
      data: {
        status: 'succeeded',
        step: 'done',
        resultFileIds,
        tokens,
        latencyMs: Date.now() - started,
        error: null,
      },
    })
  } catch (error) {
    await prisma.aiGenerationTask.update({
      where: { id: data.taskId },
      data: { error: (error as Error).message.slice(0, 1000), tokens },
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
