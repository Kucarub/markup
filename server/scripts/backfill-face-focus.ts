import { Prisma } from '@prisma/client'
import { getPrisma } from '../src/lib/prisma'
import { detectAndStoreFaceFocus } from '../src/services/faceDetection'

/** 给存量作品图与头像补算人脸焦点；已检测过的可删除 faceFocus 后重跑。 */
async function main() {
  const prisma = getPrisma()
  const files = await prisma.fileObject.findMany({
    where: {
      scene: { in: ['portfolio', 'avatar'] },
      status: 'uploaded',
      mimeType: { startsWith: 'image/' },
      // Prisma 的 Json 字段要用 DbNull 过滤数据库 NULL，直接写 null 会被校验拒绝
      faceFocus: { equals: Prisma.DbNull },
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  })

  console.info(`[backfill] 待检测图片 ${files.length} 张`)
  for (const [index, file] of files.entries()) {
    await detectAndStoreFaceFocus(file.id)
    console.info(`[backfill] ${index + 1}/${files.length} fileId=${file.id}`)
  }
  await prisma.$disconnect()
  console.info('[backfill] 完成')
}

main().catch((error) => {
  console.error('[backfill] 失败', error)
  process.exit(1)
})
