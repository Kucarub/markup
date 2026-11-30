<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { createAdminMenu, updateAdminMenu, type AdminMenu } from '@/api/admin'
import { useAuthStore } from '@/stores/auth'
import { useMenuStore } from '@/stores/menu'

interface FlatMenu extends AdminMenu {
  depth: number
  parentName: string
}

const menuStore = useMenuStore()
const auth = useAuthStore()

const dialogVisible = ref(false)
const dialogMode = ref<'create' | 'edit'>('edit')
const isCreate = computed(() => dialogMode.value === 'create')
const saving = ref(false)
const formRef = ref<any>(null)
const form = reactive({
  id: 0,
  name: '',
  sort: 0,
  parentId: null as number | null,
  path: '',
})

const rules = {
  name: [{ required: true, message: '请输入菜单名称', trigger: 'blur' }],
  sort: [{ required: true, message: '请输入排序', trigger: 'blur' }],
}

/** 树形数据拍平后仍按层级缩进展示，父节点紧随其子节点 */
const flatMenus = computed<FlatMenu[]>(() => {
  const rows: FlatMenu[] = []
  const walk = (items: AdminMenu[], depth: number, parentName: string) => {
    items.forEach((item) => {
      rows.push({ ...item, depth, parentName })
      walk(item.children || [], depth + 1, item.name)
    })
  }
  walk(menuStore.tree, 0, '—')
  return rows
})

interface ParentOption extends AdminMenu {
  disabled?: boolean
}

/** 上级菜单候选排除自身及子孙；页面节点不可作为上级 */
const parentOptions = computed<ParentOption[]>(() => {
  const strip = (items: AdminMenu[], excludeId: number): ParentOption[] =>
    items
      .filter((item) => item.id !== excludeId)
      .map((item) => ({
        ...item,
        disabled: Boolean(item.path),
        children: strip(item.children || [], excludeId),
      }))
  return strip(menuStore.tree, dialogMode.value === 'edit' ? form.id : 0)
})

onMounted(() => {
  menuStore.load(true)
})

function openCreate() {
  dialogMode.value = 'create'
  form.id = 0
  form.name = ''
  form.sort = Math.max(0, ...flatMenus.value.map((item) => item.sort)) + 10
  form.parentId = null
  form.path = ''
  dialogVisible.value = true
}

function openEdit(row: FlatMenu) {
  dialogMode.value = 'edit'
  form.id = row.id
  form.name = row.name
  form.sort = row.sort
  form.parentId = row.parentId
  form.path = row.path || ''
  dialogVisible.value = true
}

async function submit() {
  if (!auth.canManage || saving.value) return
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  const payload = {
    name: form.name.trim(),
    sort: Number(form.sort),
    parentId: form.parentId,
  }
  saving.value = true
  try {
    if (isCreate.value) {
      await createAdminMenu(payload)
    } else {
      await updateAdminMenu(form.id, payload)
    }
    ElMessage.success(isCreate.value ? '目录已创建' : '菜单已保存')
    dialogVisible.value = false
    await menuStore.load(true)
  } catch {
    // http 拦截器已统一提示错误
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="page-card">
    <div class="page-card__header">
      <div>
        <h2 class="page-title">菜单管理</h2>
        <p class="page-desc">调整后台导航菜单的名称、排序和父子级关系，保存后立即生效。</p>
      </div>
      <div class="page-card__actions">
        <el-tag type="info">共 {{ flatMenus.length }} 项</el-tag>
        <el-button type="primary" :disabled="!auth.canManage" @click="openCreate">
          新建目录
        </el-button>
      </div>
    </div>

    <el-alert
      class="menu-alert"
      type="info"
      :closable="false"
      show-icon
      title="目录点击只展开/收起，不跳转页面；把菜单的上级改为目录即可移入。审计员为只读角色。"
    />

    <el-table :data="flatMenus" row-key="id" border stripe>
      <el-table-column label="菜单名称" min-width="240">
        <template #default="{ row }">
          <span class="menu-name" :style="{ paddingLeft: `${row.depth * 22}px` }">
            <el-tag v-if="!row.path" size="small" type="warning">目录</el-tag>
            <el-tag v-else size="small" type="success">页面</el-tag>
            <span>{{ row.name }}</span>
          </span>
        </template>
      </el-table-column>
      <el-table-column label="路由路径" min-width="180">
        <template #default="{ row }">
          <code v-if="row.path">{{ row.path }}</code>
          <span v-else class="muted">—</span>
        </template>
      </el-table-column>
      <el-table-column prop="code" label="标识" min-width="140" />
      <el-table-column prop="sort" label="排序" width="90" align="center" />
      <el-table-column prop="parentName" label="上级菜单" min-width="160" />
      <el-table-column label="操作" width="100" align="center" fixed="right">
        <template #default="{ row }">
          <el-button
            link
            type="primary"
            size="small"
            :disabled="!auth.canManage"
            @click="openEdit(row)"
          >
            编辑
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="dialogVisible" :title="isCreate ? '新建目录' : '编辑菜单'" width="480px">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="路由路径">
          <el-input :model-value="form.path || '目录（无路径）'" disabled />
        </el-form-item>
        <el-form-item label="菜单名称" prop="name">
          <el-input v-model="form.name" maxlength="32" placeholder="请输入菜单名称" />
        </el-form-item>
        <el-form-item label="排序" prop="sort">
          <el-input-number
            v-model="form.sort"
            :min="0"
            :max="9999"
            controls-position="right"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="上级菜单">
          <el-tree-select
            v-model="form.parentId"
            :data="parentOptions"
            :props="{ label: 'name', children: 'children', value: 'id', disabled: 'disabled' }"
            node-key="id"
            check-strictly
            default-expand-all
            clearable
            placeholder="顶级菜单"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submit">
          {{ isCreate ? '创建' : '保存' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
.page-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-md);
}

.page-card__actions {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.page-desc {
  margin: var(--space-xs) 0 0;
  color: var(--color-text-secondary);
  font-size: var(--font-size-sm);
}

.menu-alert {
  margin: var(--space-md) 0;
}

.menu-name {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
}

.muted {
  color: var(--color-text-placeholder);
}
</style>
