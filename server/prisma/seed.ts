import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import { encryptSensitive } from '../src/utils/crypto'

/**
 * 基线种子（E2-02）：可重复执行（全部 upsert），不产生重复数据。
 * 覆盖：后台管理员、风格/城市/服务类型字典、一对演示 M/B 账号。
 */

const prisma = new PrismaClient()

const DICTS: Array<{ type: string; code: string; label: string; sort: number }> = [
  { type: 'style', code: 'fresh', label: '清新', sort: 1 },
  { type: 'style', code: 'forest', label: '森系', sort: 2 },
  { type: 'style', code: 'bridal', label: '新娘', sort: 3 },
  { type: 'style', code: 'retro', label: '复古', sort: 4 },
  { type: 'style', code: 'luxury', label: '轻奢', sort: 5 },
  { type: 'style', code: 'korean', label: '韩系', sort: 6 },
  { type: 'style', code: 'japanese', label: '日系', sort: 7 },
  { type: 'style', code: 'western', label: '欧美', sort: 8 },
  { type: 'city', code: 'shanghai', label: '上海', sort: 1 },
  { type: 'city', code: 'taicang', label: '太仓', sort: 2 },
  { type: 'city', code: 'kunshan', label: '昆山', sort: 3 },
  { type: 'service_type', code: 'bridal', label: '婚礼跟妆', sort: 1 },
  { type: 'service_type', code: 'daily', label: '日常妆造', sort: 2 },
  { type: 'service_type', code: 'event', label: '商业活动', sort: 3 },
  { type: 'service_type', code: 'photo', label: '写真拍摄', sort: 4 },
]

const ADMIN_MENUS: Array<{
  code: string
  parentCode: string | null
  name: string
  path: string | null
  sort: number
}> = [
  { code: 'dashboard', parentCode: null, name: '数据看板', path: '/dashboard', sort: 10 },
  { code: 'artist-audit', parentCode: null, name: '化妆师审核', path: '/audit/artists', sort: 20 },
  { code: 'users', parentCode: null, name: '用户管理', path: '/users', sort: 30 },
  { code: 'points', parentCode: null, name: '积分管理', path: '/points', sort: 40 },
  { code: 'demands', parentCode: null, name: '需求管理', path: '/demands', sort: 50 },
  { code: 'orders', parentCode: null, name: '服务记录', path: '/orders', sort: 60 },
  { code: 'portfolios', parentCode: null, name: '作品管理', path: '/portfolios', sort: 70 },
  { code: 'reports', parentCode: null, name: '举报处理', path: '/reports', sort: 80 },
  { code: 'feedbacks', parentCode: null, name: '意见反馈', path: '/feedbacks', sort: 90 },
  { code: 'system', parentCode: null, name: '系统设置', path: null, sort: 100 },
  { code: 'ai-config', parentCode: 'system', name: 'AI 模型配置', path: '/ai-config', sort: 10 },
  { code: 'audit-logs', parentCode: 'system', name: '审核日志', path: '/logs', sort: 20 },
  { code: 'menus', parentCode: 'system', name: '菜单管理', path: '/menus', sort: 30 },
  { code: 'ai-templates', parentCode: 'system', name: 'AI 模板管理', path: '/ai-templates', sort: 40 },
  { code: 'ai-tasks', parentCode: 'system', name: 'AI 生成任务', path: '/ai-tasks', sort: 50 },
]

async function seedAdmin() {
  const passwordHash = await bcrypt.hash('Admin@123456', 10)
  await prisma.adminUser.upsert({
    where: { username: 'admin' },
    update: { passwordHash, role: 'super', status: 'active', failCount: 0, lockedUntil: null },
    create: { username: 'admin', passwordHash, role: 'super', status: 'active' },
  })
  console.info('[seed] admin_user: admin / Admin@123456')
}

async function seedDicts() {
  for (const item of DICTS) {
    await prisma.dictItem.upsert({
      where: { type_code: { type: item.type, code: item.code } },
      update: { label: item.label, sort: item.sort, enabled: true },
      create: item,
    })
  }
  // 城市收敛为上海 / 太仓 / 昆山：停用种子清单外的旧城市，避免重复执行后残留
  const cityCodes = DICTS.filter((item) => item.type === 'city').map((item) => item.code)
  const stale = await prisma.dictItem.updateMany({
    where: { type: 'city', enabled: true, code: { notIn: cityCodes } },
    data: { enabled: false },
  })
  console.info(`[seed] dict_item: ${DICTS.length} 条，停用旧城市 ${stale.count} 条`)
}

/** 菜单只在空表时写入默认树，避免重复 seed 覆盖后台已修改的名称 / 排序 / 层级 */
async function seedAdminMenus() {
  if (await prisma.adminMenu.count()) {
    console.info('[seed] admin_menu: 保留已有菜单配置')
    return
  }
  const idByCode = new Map<string, number>()
  for (const item of ADMIN_MENUS) {
    const created = await prisma.adminMenu.create({
      data: {
        code: item.code,
        name: item.name,
        path: item.path,
        sort: item.sort,
        roles: 'super,admin,auditor',
      },
    })
    idByCode.set(item.code, created.id)
  }
  for (const item of ADMIN_MENUS) {
    if (!item.parentCode) continue
    await prisma.adminMenu.update({
      where: { code: item.code },
      data: { parentId: idByCode.get(item.parentCode) },
    })
  }
  console.info(`[seed] admin_menu: ${ADMIN_MENUS.length} 条`)
}

async function seedDemoArtist() {
  const phoneCipher = encryptSensitive('13800001234')
  const user = await prisma.userAuth.upsert({
    where: { openid: 'dev-artist-openid' },
    update: { role: 'artist', status: 'active' },
    create: {
      openid: 'dev-artist-openid',
      role: 'artist',
      nickname: '林知夏',
      phoneCipher,
    },
  })

  await prisma.artist.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      name: '林知夏',
      city: '上海',
      district: '静安区',
      years: 5,
      styles: ['fresh', 'forest', 'bridal'],
      intro: '擅长清新新娘妆与森系写真，服务过 120+ 场婚礼。',
      idCardCipher: encryptSensitive('310101199501011234'),
      status: 'approved',
      auditAt: new Date(),
      lat: 31.2291,
      lng: 121.4447,
    },
  })
  console.info('[seed] artist: 林知夏（approved）')
}

async function seedDemoCustomer() {
  const phoneCipher = encryptSensitive('13900002345')
  const user = await prisma.userAuth.upsert({
    where: { openid: 'dev-customer-openid' },
    update: { role: 'customer', status: 'active' },
    create: {
      openid: 'dev-customer-openid',
      role: 'customer',
      nickname: '林小满',
      phoneCipher,
    },
  })

  await prisma.customer.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      nickname: '林小满',
      city: '上海',
      district: '静安区',
      status: 'active',
    },
  })
  console.info('[seed] customer: 林小满')
}

async function main() {
  await seedAdmin()
  await seedDicts()
  await seedAdminMenus()
  await seedDemoArtist()
  await seedDemoCustomer()
}

main()
  .catch((error) => {
    console.error('[seed] 失败：', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
