<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'
import {
  createAiTemplate,
  fetchAiReferenceFiles,
  fetchAiTemplates,
  setAiTemplateEnabled,
  updateAiTemplate,
  uploadAiReference,
  type AiReferenceFile,
  type AiTemplateItem,
} from '@/api/admin'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const loading = ref(false)
const saving = ref(false)
const uploading = ref(false)
const items = ref<AiTemplateItem[]>([])
const referenceFiles = ref<AiReferenceFile[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const dialogVisible = ref(false)
const isCreate = ref(true)
const currentId = ref<number | null>(null)
const formRef = ref<any>(null)

const query = reactive({ scene: '', enabled: '' })
const form = reactive({
  code: '',
  scene: 'brochure_a4' as AiTemplateItem['scene'],
  name: '',
  prePrompt: '',
  prompt: '',
  referenceFileIds: [] as number[],
  enabled: false,
})

const SCENE_OPTIONS = [{ value: 'brochure_a4', label: 'A4 宣传册' }]

const rules = {
  code: [{ required: true, message: '请输入模板编码', trigger: 'blur' }],
  scene: [{ required: true, message: '请选择场景', trigger: 'change' }],
  name: [{ required: true, message: '请输入模板名称', trigger: 'blur' }],
  prompt: [{ required: true, message: '请输入提示词', trigger: 'blur' }],
}

function fileIds(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is number => typeof item === 'number')
}

function sceneLabel(scene: string) {
  return SCENE_OPTIONS.find((item) => item.value === scene)?.label || scene
}

async function load() {
  loading.value = true
  try {
    const result = await fetchAiTemplates({
      page: page.value,
      pageSize: pageSize.value,
      ...(query.scene ? { scene: query.scene } : {}),
      ...(query.enabled ? { enabled: query.enabled } : {}),
    })
    items.value = result.items
    total.value = result.total
  } finally {
    loading.value = false
  }
}

async function loadReferenceFiles() {
  try {
    referenceFiles.value = await fetchAiReferenceFiles()
  } catch {
    // http 拦截器已统一提示错误
  }
}

function search() {
  page.value = 1
  void load()
}

function resetQuery() {
  query.scene = ''
  query.enabled = ''
  search()
}

function openCreate() {
  isCreate.value = true
  currentId.value = null
  Object.assign(form, {
    code: '',
    scene: 'brochure_a4',
    name: '',
    prePrompt: '',
    prompt: '',
    referenceFileIds: [],
    enabled: false,
  })
  dialogVisible.value = true
}

function openEdit(row: AiTemplateItem) {
  isCreate.value = false
  currentId.value = row.id
  Object.assign(form, {
    code: row.code,
    scene: row.scene,
    name: row.name,
    prePrompt: row.prePrompt || '',
    prompt: row.prompt,
    referenceFileIds: fileIds(row.referenceFileIds),
    enabled: row.enabled,
  })
  dialogVisible.value = true
}

async function save() {
  if (!auth.canManage) return
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  saving.value = true
  try {
    if (isCreate.value) {
      await createAiTemplate({
        code: form.code.trim(),
        scene: form.scene,
        name: form.name.trim(),
        prePrompt: form.prePrompt.trim(),
        prompt: form.prompt.trim(),
        referenceFileIds: form.referenceFileIds,
        enabled: form.enabled,
      })
      ElMessage.success('模板已创建')
    } else if (currentId.value) {
      await updateAiTemplate(currentId.value, {
        name: form.name.trim(),
        prePrompt: form.prePrompt.trim(),
        prompt: form.prompt.trim(),
        referenceFileIds: form.referenceFileIds,
      })
      ElMessage.success('已生成新版本，需手动启用后生效')
    }
    dialogVisible.value = false
    await load()
  } finally {
    saving.value = false
  }
}

async function toggleEnabled(row: AiTemplateItem) {
  if (!auth.canManage) return
  const action = row.enabled ? '停用' : '启用'
  await ElMessageBox.confirm(`确认${action}模板 ${row.code}@${row.version}？`, action, {
    type: 'warning',
  })
  await setAiTemplateEnabled(row.id, !row.enabled)
  ElMessage.success(`${action}成功`)
  await load()
}

async function handleUpload(options: { file: File }) {
  uploading.value = true
  try {
    const fileId = await uploadAiReference(options.file)
    if (!form.referenceFileIds.includes(fileId)) form.referenceFileIds.push(fileId)
    await loadReferenceFiles()
    ElMessage.success('参考图已上传')
  } finally {
    uploading.value = false
  }
}

onMounted(() => {
  void load()
  void loadReferenceFiles()
})
</script>

<template>
  <div v-loading="loading" class="page-card ai-templates">
    <div class="ai-templates__head">
      <div>
        <h2>AI 模板管理</h2>
        <p>编辑会生成新版本；同一场景只启用一个版本，历史任务仍按原版本追溯。</p>
      </div>
      <el-button v-if="auth.canManage" type="primary" @click="openCreate">新建模板</el-button>
    </div>

    <div class="ai-templates__filters">
      <el-select v-model="query.scene" clearable placeholder="全部场景" style="width: 180px">
        <el-option v-for="item in SCENE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
      </el-select>
      <el-select v-model="query.enabled" clearable placeholder="全部状态" style="width: 140px">
        <el-option label="已启用" value="true" />
        <el-option label="已停用" value="false" />
      </el-select>
      <el-button type="primary" @click="search">查询</el-button>
      <el-button @click="resetQuery">重置</el-button>
    </div>

    <el-table :data="items" border stripe>
      <el-table-column prop="id" label="ID" width="70" />
      <el-table-column prop="code" label="编码" width="140" />
      <el-table-column prop="name" label="名称" width="160" />
      <el-table-column label="场景" width="130">
        <template #default="{ row }">{{ sceneLabel(row.scene) }}</template>
      </el-table-column>
      <el-table-column label="版本" width="110">
        <template #default="{ row }">{{ row.code }}@{{ row.version }}</template>
      </el-table-column>
      <el-table-column prop="prePrompt" label="前置提示词" min-width="220" show-overflow-tooltip />
      <el-table-column prop="prompt" label="风格提示词" min-width="220" show-overflow-tooltip />
      <el-table-column label="启用" width="90">
        <template #default="{ row }">
          <el-tag :type="row.enabled ? 'success' : 'info'" effect="plain">
            {{ row.enabled ? '已启用' : '停用' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="180" fixed="right">
        <template #default="{ row }">
          <el-button v-if="auth.canManage" link type="primary" @click="openEdit(row)">编辑</el-button>
          <el-button
            v-if="auth.canManage"
            link
            :type="row.enabled ? 'danger' : 'success'"
            @click="toggleEnabled(row)"
          >
            {{ row.enabled ? '停用' : '启用' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-pagination
      v-model:current-page="page"
      v-model:page-size="pageSize"
      :total="total"
      layout="total, sizes, prev, pager, next"
      @current-change="load"
      @size-change="search"
    />

    <el-dialog v-model="dialogVisible" :title="isCreate ? '新建模板' : '编辑模板（生成新版本）'" width="720px">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="编码" prop="code">
          <el-input v-model="form.code" :disabled="!isCreate || !auth.canManage" placeholder="如 tpo_default" />
        </el-form-item>
        <el-form-item label="场景" prop="scene">
          <el-select v-model="form.scene" :disabled="!isCreate || !auth.canManage">
            <el-option v-for="item in SCENE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="名称" prop="name">
          <el-input v-model="form.name" :disabled="!auth.canManage" />
        </el-form-item>
        <el-form-item label="前置提示词" prop="prePrompt">
          <el-input
            v-model="form.prePrompt"
            type="textarea"
            :rows="8"
            :disabled="!auth.canManage"
            placeholder="供应商无关的通用约束；留空则使用服务端默认提示词"
          />
        </el-form-item>
        <el-form-item label="风格提示词" prop="prompt">
          <el-input
            v-model="form.prompt"
            type="textarea"
            :rows="5"
            :disabled="!auth.canManage"
            placeholder="支持 {{字段名}} 占位符"
          />
        </el-form-item>
        <el-form-item label="参考图">
          <div class="ai-config__hint">参考图选填；仅支持视觉输入的模型可使用，DeepSeek 请留空。</div>
          <div class="ai-templates__reference">
            <el-select
              v-model="form.referenceFileIds"
              multiple
              filterable
              :disabled="!auth.canManage"
              placeholder="选择参考图"
              style="width: 100%"
            >
              <el-option
                v-for="file in referenceFiles"
                :key="file.id"
                :label="`${file.id} · ${file.mimeType} · ${file.size}B`"
                :value="file.id"
              />
            </el-select>
            <el-upload
              v-if="auth.canManage"
              :show-file-list="false"
              :http-request="handleUpload"
              accept="image/png,image/jpeg,image/webp"
            >
              <el-button :loading="uploading">上传参考图</el-button>
            </el-upload>
            <div class="ai-templates__preview">
              <el-image
                v-for="file in referenceFiles.filter((item) => form.referenceFileIds.includes(item.id))"
                :key="file.id"
                :src="file.url"
                :preview-src-list="referenceFiles.map((item) => item.url)"
                preview-teleported
                fit="cover"
                class="ai-templates__thumb"
              />
            </div>
          </div>
        </el-form-item>
        <el-form-item v-if="isCreate" label="立即启用">
          <el-switch v-model="form.enabled" :disabled="!auth.canManage" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="!auth.canManage" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
.ai-templates {
  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-md);
    margin-bottom: var(--space-md);

    h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 650;
    }

    p {
      margin: 6px 0 0;
      color: var(--color-text-secondary);
      font-size: 12px;
    }
  }

  &__filters {
    display: flex;
    gap: var(--space-sm);
    margin-bottom: var(--space-md);
  }

  &__reference {
    width: 100%;
  }

  &__preview {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
    margin-top: var(--space-sm);
  }

  &__thumb {
    width: 64px;
    height: 64px;
    border-radius: 6px;
  }
}
</style>
