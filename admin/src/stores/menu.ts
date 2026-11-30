import { defineStore } from 'pinia'
import { ref } from 'vue'
import { fetchAdminMenus, type AdminMenu } from '@/api/admin'

function node(
  id: number,
  code: string,
  name: string,
  path: string | null,
  sort: number,
  children: AdminMenu[] = [],
): AdminMenu {
  return { id, parentId: null, code, name, path, icon: null, sort, children }
}

/** 接口未就绪/迁移未执行时的展示回退，保证左侧导航不会空白 */
const FALLBACK_MENUS: AdminMenu[] = [
  node(1, 'dashboard', '数据看板', '/dashboard', 10),
  node(2, 'artist-audit', '化妆师审核', '/audit/artists', 20),
  node(3, 'users', '用户管理', '/users', 30),
  node(4, 'points', '积分管理', '/points', 40),
  node(5, 'demands', '需求管理', '/demands', 50),
  node(6, 'orders', '服务记录', '/orders', 60),
  node(7, 'portfolios', '作品管理', '/portfolios', 70),
  node(8, 'reports', '举报处理', '/reports', 80),
  node(9, 'feedbacks', '意见反馈', '/feedbacks', 90),
  node(10, 'system', '系统设置', null, 100, [
    node(11, 'ai-config', 'AI 模型配置', '/ai-config', 10),
    node(12, 'audit-logs', '审核日志', '/logs', 20),
    node(13, 'menus', '菜单管理', '/menus', 30),
    node(14, 'ai-templates', 'AI 模板管理', '/ai-templates', 40),
    node(15, 'ai-tasks', 'AI 生成任务', '/ai-tasks', 50),
  ]),
]

export const useMenuStore = defineStore('admin-menu', () => {
  const tree = ref<AdminMenu[]>(FALLBACK_MENUS)
  const loaded = ref(false)
  const loading = ref(false)

  async function load(force = false) {
    if (loaded.value && !force) return tree.value
    loading.value = true
    try {
      tree.value = await fetchAdminMenus()
    } catch {
      // 菜单接口不可用时保留内置结构，页面仍可正常导航
      tree.value = FALLBACK_MENUS
    } finally {
      loaded.value = true
      loading.value = false
    }
    return tree.value
  }

  function invalidate() {
    loaded.value = false
  }

  return { tree, loaded, loading, load, invalidate }
})
