<script setup lang="ts">
import type { AdminMenu } from '@/api/admin'

defineProps<{ menus: AdminMenu[] }>()

/** 目录节点不对应路由，index 只用于 el-menu 展开状态 */
function groupIndex(menu: AdminMenu) {
  return `group-${menu.id}`
}
</script>

<template>
  <template v-for="menu in menus" :key="menu.id">
    <el-sub-menu v-if="!menu.path" :index="groupIndex(menu)">
      <template #title>{{ menu.name }}</template>
      <AdminMenuTree v-if="menu.children && menu.children.length" :menus="menu.children" />
    </el-sub-menu>
    <el-menu-item v-else :index="menu.path || groupIndex(menu)">
      {{ menu.name }}
    </el-menu-item>
  </template>
</template>
