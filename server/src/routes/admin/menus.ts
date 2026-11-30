import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { getPrisma } from '../../lib/prisma'
import { ADMIN_ALL, ADMIN_MANAGE, requireAdminRole } from '../../middlewares/adminRole'
import { requireAuth } from '../../middlewares/auth'
import { AppError } from '../../utils/errors'
import { asyncHandler } from '../../utils/asyncHandler'

/**
 * 后台导航菜单：只读接口按角色下发菜单树；管理接口只改展示属性，
 * 路由组件仍由前端静态映射，避免下发组件名带来的安全问题。
 */
export const adminMenuRouter = Router()

interface AdminMenuItem {
  id: number
  parentId: number | null
  code: string
  name: string
  path: string | null
  icon: string | null
  sort: number
  children: AdminMenuItem[]
}

interface MenuRow {
  id: number
  parentId: number | null
  code: string
  name: string
  path: string | null
  icon: string | null
  roles: string | null
  sort: number
}

function roleList(row: MenuRow): string[] {
  return (row.roles || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function visibleTo(row: MenuRow, role: string | undefined): boolean {
  const roles = roleList(row)
  return !role || roles.length === 0 || roles.includes(role)
}

function toDto(row: MenuRow): AdminMenuItem {
  return {
    id: row.id,
    parentId: row.parentId,
    code: row.code,
    name: row.name,
    path: row.path,
    icon: row.icon,
    sort: row.sort,
    children: [],
  }
}

/** 按 sort / id 排序并组装树；父节点被角色过滤时，子节点提升为顶级 */
function buildTree(rows: MenuRow[]): AdminMenuItem[] {
  const nodes = new Map<number, AdminMenuItem>()
  rows.forEach((row) => nodes.set(row.id, toDto(row)))

  const roots: AdminMenuItem[] = []
  rows.forEach((row) => {
    const node = nodes.get(row.id)!
    const parent = row.parentId ? nodes.get(row.parentId) : null
    if (parent) parent.children.push(node)
    else roots.push(node)
  })
  return roots
}

const parentIdSchema = z.preprocess(
  (value) => (value === '' || value === undefined ? null : value),
  z.union([
    z.number().int().positive(),
    z.string().regex(/^\d+$/, '上级菜单 ID 不合法').transform(Number),
    z.null(),
  ]),
)

const updateSchema = z.object({
  name: z.string().trim().min(1, '菜单名称不能为空').max(32, '菜单名称不超过 32 个字'),
  sort: z.coerce.number().int().min(0, '排序不能小于 0').max(9999, '排序不能大于 9999'),
  parentId: parentIdSchema,
})

const createSchema = z.object({
  name: z.string().trim().min(1, '目录名称不能为空').max(32, '目录名称不超过 32 个字'),
  sort: z.coerce.number().int().min(0, '排序不能小于 0').max(9999, '排序不能大于 9999').default(0),
  parentId: parentIdSchema,
})

adminMenuRouter.get(
  '/admin/menus',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_ALL),
  asyncHandler(async (req, res) => {
    const role = req.auth!.adminRole as string | undefined
    const rows = await getPrisma().adminMenu.findMany({
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    })
    res.ok(buildTree(rows.filter((row) => visibleTo(row as MenuRow, role))))
  }),
)

/** 新建目录：path 为空，左侧点击只展开/收起，不触发路由跳转 */
adminMenuRouter.post(
  '/admin/menus',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_MANAGE),
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body)
    const prisma = getPrisma()

    if (input.parentId) {
      const parent = await prisma.adminMenu.findUnique({
        where: { id: input.parentId },
        select: { id: true, path: true },
      })
      if (!parent || parent.path) throw AppError.badRequest('上级菜单必须是目录')
    }

    const created = await prisma.adminMenu.create({
      data: {
        code: `custom-${randomUUID()}`,
        name: input.name,
        sort: input.sort,
        parentId: input.parentId,
        path: null,
        roles: 'super,admin,auditor',
      },
    })

    await prisma.auditLog.create({
      data: {
        targetType: 'admin_menu',
        targetId: created.id,
        action: 'create',
        reason: `新建目录菜单「${created.name}」`,
        operatorId: req.auth!.uid,
      },
    })

    res.ok(toDto(created as MenuRow))
  }),
)

adminMenuRouter.put(
  '/admin/menus/:id',
  requireAuth('admin'),
  requireAdminRole(...ADMIN_MANAGE),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) throw AppError.badRequest('菜单 ID 不合法')
    const input = updateSchema.parse(req.body)

    const prisma = getPrisma()
    const current = await prisma.adminMenu.findUnique({ where: { id } })
    if (!current) throw AppError.notFound('菜单不存在')

    const rows = await prisma.adminMenu.findMany({
      select: { id: true, parentId: true, name: true, path: true },
    })
    const parentMap = new Map(rows.map((row) => [row.id, row.parentId]))

    if (input.parentId) {
      const parent = rows.find((row) => row.id === input.parentId)
      if (!parent) throw AppError.badRequest('上级菜单不存在')
      if (parent.path) throw AppError.badRequest('上级菜单必须是目录')
      // 沿父链向上走，若遇到自己则说明会把菜单挂到自己的子孙节点下
      const seen = new Set<number>()
      let cursor: number | null = input.parentId
      while (cursor) {
        if (cursor === id) throw AppError.badRequest('不能将菜单移动到自己的子菜单下')
        if (seen.has(cursor)) break
        seen.add(cursor)
        cursor = parentMap.get(cursor) ?? null
      }
    }

    const updated = await prisma.adminMenu.update({
      where: { id },
      data: { name: input.name, sort: input.sort, parentId: input.parentId },
    })

    const parentName = input.parentId
      ? rows.find((row) => row.id === input.parentId)?.name || `ID ${input.parentId}`
      : '顶级菜单'
    await prisma.auditLog.create({
      data: {
        targetType: 'admin_menu',
        targetId: id,
        action: 'update',
        reason: `更新菜单「${updated.name}」：排序 ${updated.sort}，上级 ${parentName}`,
        operatorId: req.auth!.uid,
      },
    })

    res.ok(toDto(updated as MenuRow))
  }),
)
