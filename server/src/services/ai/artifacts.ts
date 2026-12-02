import { getPrisma } from '../../lib/prisma'
import { buildObjectKey, STORAGE_BUCKET, writeObject } from '../storage'

export interface StoredAiFile {
  id: number
  objectKey: string
}

/** A4 产物统一落库：正式任务与后台模板测试共用。 */
export async function storeAiPdf(
  bytes: Buffer,
  userId: number | null,
): Promise<StoredAiFile> {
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
  return { id: file.id, objectKey: file.objectKey }
}

/** 后台/任务产出的 HTML 需要能独立打开预览，必须自带编码声明，否则浏览器会按本地默认编码解码成乱码。 */
function toStandaloneHtml(html: string): string {
  if (/<html[\s>]/i.test(html)) return html
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AI 生成页面</title>
</head>
<body>
${html}
</body>
</html>`
}

export async function storeAiHtml(
  html: string,
  userId: number | null,
): Promise<StoredAiFile> {
  const bytes = Buffer.from(toStandaloneHtml(html), 'utf8')
  const objectKey = buildObjectKey('ai_html', 'html')
  await writeObject(objectKey, bytes)
  const file = await getPrisma().fileObject.create({
    data: {
      userId,
      scene: 'ai_html',
      bucket: STORAGE_BUCKET,
      objectKey,
      size: bytes.length,
      mimeType: 'text/html; charset=utf-8',
      status: 'uploaded',
    },
  })
  return { id: file.id, objectKey: file.objectKey }
}
