<script setup lang="ts">
import { ElMessageBox } from 'element-plus'
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { AdminMenu } from '@/api/admin'
import AdminMenuTree from '@/components/AdminMenuTree.vue'
import { useAuthStore } from '@/stores/auth'
import { useMenuStore } from '@/stores/menu'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const menuStore = useMenuStore()

const activeMenu = computed(() => (route.meta.activeMenu as string) || route.path)
const displayName = computed(() => auth.name || '运营同学')

/** 当前路由所在的目录链，用于展开对应父级菜单 */
function collectOpenGroups(items: AdminMenu[], chain: string[]): string[] {
  for (const item of items) {
    if (item.path === activeMenu.value) return chain
    if (item.children?.length) {
      const found = collectOpenGroups(item.children, [...chain, `group-${item.id}`])
      if (found.length) return found
    }
  }
  return []
}
const defaultOpeneds = computed(() => collectOpenGroups(menuStore.tree, []))

onMounted(() => {
  menuStore.load()
})

async function handleLogout() {
  await ElMessageBox.confirm('确认退出登录？', '提示', {
    confirmButtonText: '退出',
    cancelButtonText: '取消',
    type: 'warning',
  })
  auth.logout()
  menuStore.invalidate()
  router.replace('/login')
}
</script>

<template>
  <el-container class="layout">
    <el-aside width="220px" class="layout__aside">
      <div class="layout__brand">后台管理系统</div>
      <el-menu
        :key="activeMenu"
        :default-active="activeMenu"
        :default-openeds="defaultOpeneds"
        router
        class="layout__menu"
      >
        <AdminMenuTree :menus="menuStore.tree" />
      </el-menu>
    </el-aside>

    <el-container>
      <el-header class="layout__header">
        <span class="layout__header-title">{{ route.meta.title }}</span>
        <div class="layout__header-right">
          <span class="layout__role">{{ auth.roleLabel }}</span>
          <span class="layout__user">{{ displayName }}</span>
          <el-button link type="primary" @click="handleLogout">退出登录</el-button>
        </div>
      </el-header>

      <el-main class="layout__main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<style scoped lang="scss">
.layout {
  height: 100vh;

  &__aside {
    background: #ffffff;
    border-right: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
  }

  &__brand {
    height: 60px;
    display: flex;
    align-items: center;
    padding: 0 var(--space-lg);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-primary-dark);
    border-bottom: 1px solid var(--color-divider);
  }

  &__menu {
    border-right: none;
    flex: 1;
  }

  &__header {
    height: 60px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #ffffff;
    border-bottom: 1px solid var(--color-border);
  }

  &__header-title {
    font-size: var(--font-size-md);
    font-weight: 600;
  }

  &__header-right {
    display: flex;
    align-items: center;
    gap: var(--space-md);
  }

  &__role {
    padding: 2px var(--space-sm);
    border-radius: var(--radius-sm);
    font-size: var(--font-size-xs);
    color: var(--color-primary);
    background: var(--color-primary-tint);
  }

  &__user {
    color: var(--color-text-secondary);
  }

  &__main {
    padding: var(--space-lg);
    background: var(--color-bg-page);
  }
}
</style>
