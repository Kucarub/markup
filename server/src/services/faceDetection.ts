import { Prisma } from '@prisma/client'
import { getPrisma } from '../lib/prisma'
import { modelDetectFaces } from './ai/modelClient'
import { readObject } from './storage'

/** 只对作品图和头像做人脸位置检测；其他场景不检测。 */
const DETECT_SCENES = new Set(['portfolio', 'avatar'])
const MAX_CONCURRENCY = 4

let active = 0
const waiting: Array<() => void> = []

async function withConcurrency<T>(task: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENCY) {
    await new Promise<void>((resolve) => waiting.push(resolve))
  }
  active += 1
  try {
    return await task()
  } finally {
    active -= 1
    waiting.shift()?.()
  }
}

/**
 * 读取已上传图片 → 调用 MediaPipe 检测 → 把焦点写回 fileObject。
 * 检测失败或无人脸都写可识别的结果，不抛错、不阻塞上传。
 */
export async function detectAndStoreFaceFocus(fileId: number): Promise<void> {
  await withConcurrency(async () => {
    const prisma = getPrisma()
    const file = await prisma.fileObject.findUnique({ where: { id: fileId } })
    if (!file || file.status !== 'uploaded' || !DETECT_SCENES.has(file.scene)) return
    if (!file.mimeType.startsWith('image/')) return

    const detectedAt = new Date().toISOString()
    try {
      const bytes = await readObject(file.objectKey)
      const result = await modelDetectFaces({
        imageBase64: `data:${file.mimeType};base64,${bytes.toString('base64')}`,
      })
      const face = result.faces[0]
      await prisma.fileObject.update({
        where: { id: fileId },
        data: {
          faceFocus: {
            focus: result.focus,
            bbox: face?.bbox ?? [],
            score: face?.score ?? 0,
            model: result.model,
            detectedAt,
          } as Prisma.InputJsonValue,
        },
      })
    } catch (error) {
      await prisma.fileObject.update({
        where: { id: fileId },
        data: {
          faceFocus: {
            focus: null,
            model: 'mediapipe-face-detection-short-range',
            detectedAt,
            error: (error as Error).message.slice(0, 200),
          } as Prisma.InputJsonValue,
        },
      })
    }
  })
}

/** 上传成功后调用：后台执行，调用方无需等待。 */
export function scheduleFaceDetection(fileId: number): void {
  void detectAndStoreFaceFocus(fileId).catch(() => {})
}
