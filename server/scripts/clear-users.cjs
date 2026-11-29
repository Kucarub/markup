/* eslint-disable */
/**
 * 清除用户及其全部关联数据（不可撤销）。
 *
 * 用法：
 *   npm run db:clear-users -- --dry-run            # 预览将清理的表和行数
 *   npm run db:clear-users -- --yes                # 本地库直接清理
 *   npm run db:clear-users -- --remote --yes       # 远程库需显式声明
 *
 * 保护规则：
 *   - 默认只允许 localhost / 127.0.0.1 / ::1
 *   - NODE_ENV=production 时必须使用 --force-production --remote --yes
 *   - 不清 admin_user / audit_log / dict_item / stats_daily
 *   - event_log / file_object 只清 user_id 非空的记录
 */
const path = require('node:path')
const readline = require('node:readline/promises')
const dotenv = require('dotenv')
const { PrismaClient } = require('@prisma/client')

dotenv.config({ path: path.resolve(__dirname, '..', '.env') })

const args = process.argv.slice(2)
const DRY_RUN = args.includes('--dry-run')
const ASSUMED_YES = args.includes('--yes')
const ALLOW_REMOTE = args.includes('--remote')
const FORCE_PRODUCTION = args.includes('--force-production')
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

function quoteIdent(name) {
  return `\`${String(name).replace(/`/g, '``')}\``
}

function fail(message) {
  console.error(`[clear-users] ${message}`)
  process.exit(1)
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) fail('缺少 DATABASE_URL，请检查 server/.env')

  let url
  try {
    url = new URL(databaseUrl)
  } catch {
    fail('DATABASE_URL 格式不合法')
  }

  const bareHost = url.hostname.replace(/^\[|\]$/g, '')
  const isLocal = LOCAL_HOSTS.has(bareHost) || LOCAL_HOSTS.has(url.hostname)
  const dbName = url.pathname.replace(/^\//, '') || '(default)'

  if (process.env.NODE_ENV === 'production' && !FORCE_PRODUCTION) {
    fail('NODE_ENV=production，拒绝清理；如确认请加 --force-production --remote --yes')
  }
  if (!isLocal && !ALLOW_REMOTE) {
    fail(`目标库 ${url.hostname}/${dbName} 不是本地库；如确认请加 --remote --yes`)
  }

  const safeUrl = new URL(databaseUrl)
  if (safeUrl.password) safeUrl.password = '***'
  console.log(`[clear-users] 目标：${safeUrl.toString()}`)

  const prisma = new PrismaClient()
  try {
    // 1) 从外键关系推导所有直接/间接依赖 user_auth 的表
    const edges = await prisma.$queryRawUnsafe(`
      SELECT TABLE_NAME, REFERENCED_TABLE_NAME
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL
    `)
    const childrenByParent = new Map()
    for (const edge of edges) {
      const list = childrenByParent.get(edge.REFERENCED_TABLE_NAME) || []
      list.push(edge.TABLE_NAME)
      childrenByParent.set(edge.REFERENCED_TABLE_NAME, list)
    }

    const closure = new Set()
    const stack = ['user_auth']
    while (stack.length) {
      const parent = stack.pop()
      for (const child of childrenByParent.get(parent) || []) {
        if (!closure.has(child)) {
          closure.add(child)
          stack.push(child)
        }
      }
    }

    // 2) 没有外键但带 user_id 的表（如 event_log / file_object）
    const userColumnTables = await prisma.$queryRawUnsafe(`
      SELECT DISTINCT c.TABLE_NAME
      FROM information_schema.COLUMNS c
      JOIN information_schema.TABLES t
        ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
      WHERE c.TABLE_SCHEMA = DATABASE()
        AND c.COLUMN_NAME = 'user_id'
        AND t.TABLE_TYPE = 'BASE TABLE'
    `)
    const extraTables = userColumnTables
      .map((row) => row.TABLE_NAME)
      .filter((table) => table !== 'user_auth' && !closure.has(table))
      .sort()

    const truncateTables = [...closure].sort()
    const allTables = ['user_auth', ...truncateTables, ...extraTables]

    const counts = {}
    for (const table of allTables) {
      const rows = await prisma.$queryRawUnsafe(`SELECT COUNT(*) AS count FROM ${quoteIdent(table)}`)
      counts[table] = Number(rows[0].count)
    }

    console.log('\n即将清除以下数据（不可撤销）：')
    for (const table of allTables) {
      console.log(`  - ${table}: ${counts[table]} 行`)
    }
    console.log(
      '\n保留：admin_user / audit_log / dict_item / stats_daily，以及 event_log / file_object 中 user_id 为空的记录',
    )

    if (DRY_RUN) {
      console.log('\n[clear-users] dry-run 完成，未修改数据')
      return
    }

    if (!ASSUMED_YES) {
      if (!process.stdin.isTTY) fail('非交互环境请使用 --yes 显式确认')
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
      const answer = (await rl.question('输入 yes 确认清理：')).trim().toLowerCase()
      rl.close()
      if (answer !== 'yes') {
        console.log('[clear-users] 已取消')
        return
      }
    }

    await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0')
    try {
      for (const table of [...truncateTables, 'user_auth']) {
        await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${quoteIdent(table)}`)
      }
      for (const table of extraTables) {
        await prisma.$executeRawUnsafe(`DELETE FROM ${quoteIdent(table)} WHERE user_id IS NOT NULL`)
      }
    } finally {
      await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1')
    }

    const remaining = await prisma.$queryRawUnsafe('SELECT COUNT(*) AS count FROM user_auth')
    console.log(`[clear-users] 完成，user_auth 剩余 ${Number(remaining[0].count)} 行`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
