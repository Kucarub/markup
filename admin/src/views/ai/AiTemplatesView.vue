<script setup lang="ts">
import { ElLoading, ElMessage, ElMessageBox } from 'element-plus'
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import {
  createAiTemplate,
  deleteAiTemplate,
  fetchAiReferenceFiles,
  fetchAiTemplateDefaultData,
  fetchAiTemplates,
  setAiTemplateEnabled,
  testAiTemplate,
  updateAiTemplate,
  updateAiTemplateDefaultData,
  uploadAiReference,
  type AiReferenceFile,
  type AiTemplateItem,
  type AiTemplateProvider,
  type AiTemplateTestResult,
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
const defaultDataVisible = ref(false)
const defaultDataLoading = ref(false)
const defaultDataSaving = ref(false)
const defaultDataText = ref('{}')
const testingId = ref<number | null>(null)
const testDialogVisible = ref(false)
const testResult = ref<AiTemplateTestResult | null>(null)
/** 全屏 loading 实例：请求结束或组件卸载时都要关闭，避免遮罩残留 */
let testLoadingInstance: ReturnType<typeof ElLoading.service> | null = null

const query = reactive({ scene: '', enabled: '' })
const form = reactive({
  code: '',
  scene: 'brochure_a4' as AiTemplateItem['scene'],
  name: '',
  provider: 'deepseek' as AiTemplateProvider,
  prePrompt: '',
  prompt: '',
  referenceFileIds: [] as number[],
  enabled: false,
})

const SCENE_OPTIONS = [{ value: 'brochure_a4', label: 'A4 宣传册' }]
const PROVIDER_OPTIONS: Array<{ value: AiTemplateProvider; label: string }> = [
  { value: 'deepseek', label: 'DeepSeek（文本，不支持参考图）' },
  { value: 'zhipu', label: '智谱 glm-4.6v（视觉，可用参考图）' },
]

function providerLabel(provider: AiTemplateProvider) {
  return provider === 'zhipu' ? '智谱视觉' : 'DeepSeek'
}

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
    provider: 'deepseek',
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
    provider: row.provider || 'deepseek',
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
        provider: form.provider,
        prePrompt: form.prePrompt.trim(),
        prompt: form.prompt.trim(),
        referenceFileIds: form.referenceFileIds,
        enabled: form.enabled,
      })
      ElMessage.success('模板已创建')
    } else if (currentId.value) {
      await updateAiTemplate(currentId.value, {
        name: form.name.trim(),
        provider: form.provider,
        prePrompt: form.prePrompt.trim(),
        prompt: form.prompt.trim(),
        referenceFileIds: form.referenceFileIds,
      })
      ElMessage.success('模板已修改并立即生效')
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
    closeOnClickModal: false,
  })
  await setAiTemplateEnabled(row.id, !row.enabled)
  ElMessage.success(`${action}成功`)
  await load()
}

async function removeTemplate(row: AiTemplateItem) {
  if (!auth.canManage) return
  await ElMessageBox.confirm(
    `确认删除模板 ${row.code}@${row.version}？删除后不可恢复。`,
    '删除模板',
    { type: 'warning', closeOnClickModal: false },
  )
  await deleteAiTemplate(row.id)
  ElMessage.success('模板已删除')
  await load()
}

async function openDefaultData() {
  defaultDataVisible.value = true
  defaultDataLoading.value = true
  try {
    const result = await fetchAiTemplateDefaultData('brochure_a4')
    defaultDataText.value = JSON.stringify(result.data, null, 2)
  } catch {
    defaultDataVisible.value = false
  } finally {
    defaultDataLoading.value = false
  }
}

async function saveDefaultData() {
  if (!auth.canManage) return
  let parsed: unknown
  try {
    parsed = JSON.parse(defaultDataText.value)
  } catch {
    ElMessage.error('默认数据必须是合法 JSON')
    return
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    ElMessage.error('默认数据必须是 JSON 对象')
    return
  }
  defaultDataSaving.value = true
  try {
    await updateAiTemplateDefaultData({
      scene: 'brochure_a4',
      data: parsed as Record<string, unknown>,
    })
    ElMessage.success('默认数据已保存')
    defaultDataVisible.value = false
  } finally {
    defaultDataSaving.value = false
  }
}

async function testTemplate(row: AiTemplateItem) {
  if (!auth.canManage) return
  await ElMessageBox.confirm(
    `将使用「默认数据编辑」中的系统默认数据，真实调用模型生成一版 A4 预览，会产生模型费用。确认测试 ${row.code}@${row.version}？`,
    '测试生成',
    { type: 'warning', confirmButtonText: '开始测试', closeOnClickModal: false },
  )
  const loading = ElLoading.service({
    lock: true,
    fullscreen: true,
    text: '正在调用模型生成 A4 预览，约需 10~30 秒，请勿关闭页面…',
    background: 'rgba(255, 255, 255, 0.72)',
  })
  testLoadingInstance = loading
  testingId.value = row.id
  try {
    testResult.value = await testAiTemplate(row.id)
    testDialogVisible.value = true
  } finally {
    loading.close()
    testLoadingInstance = null
    testingId.value = null
  }
}

function openTestFile(url: string) {
  window.open(url, '_blank', 'noopener')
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

onBeforeUnmount(() => {
  testLoadingInstance?.close()
  testLoadingInstance = null
})
</script>

<template>
  <div v-loading="loading" class="page-card ai-templates">
    <div class="ai-templates__head">
      <div>
        <h2>AI 模板管理</h2>
        <p>编辑会直接修改当前模板并立即生效；同一场景可同时启用多个模板，小程序生成时由用户选择风格。</p>
      </div>
      <div class="ai-templates__actions">
        <el-button v-if="auth.canManage" @click="openDefaultData">默认数据编辑</el-button>
        <el-button v-if="auth.canManage" type="primary" @click="openCreate">新建模板</el-button>
      </div>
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
      <el-table-column label="模型" width="120">
        <template #default="{ row }">
          <el-tag :type="row.provider === 'zhipu' ? 'success' : 'info'" effect="plain">
            {{ providerLabel(row.provider) }}
          </el-tag>
        </template>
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
      <el-table-column label="操作" width="260" fixed="right">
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
          <el-button
            v-if="auth.canManage"
            link
            type="primary"
            :loading="testingId === row.id"
            :disabled="testingId !== null && testingId !== row.id"
            @click="testTemplate(row)"
          >
            测试生成
          </el-button>
          <el-button
            v-if="auth.canManage"
            link
            type="danger"
            :disabled="row.enabled"
            :title="row.enabled ? '启用中的模板不可删除，请先停用' : ''"
            @click="removeTemplate(row)"
          >
            删除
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

    <el-dialog
      v-model="dialogVisible"
      :title="isCreate ? '新建模板' : '编辑模板'"
      width="720px"
      :close-on-click-modal="false"
    >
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
        <el-form-item label="模型">
          <el-select v-model="form.provider" :disabled="!auth.canManage" style="width: 100%">
            <el-option
              v-for="item in PROVIDER_OPTIONS"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
          <div class="ai-config__hint">使用参考图时必须选智谱视觉模型；DeepSeek 不支持参考图。</div>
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
          <div class="ai-config__hint">
            参考图选填；使用参考图时请在上方“模型”中选择智谱视觉模型 glm-4.6v，DeepSeek
            不支持参考图。
          </div>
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

    <el-dialog
      v-model="defaultDataVisible"
      title="默认数据编辑（A4 宣传册）"
      width="720px"
      :close-on-click-modal="false"
    >
      <div v-loading="defaultDataLoading">
        <div class="ai-config__hint">
          测试生成使用的系统默认数据，JSON 对象；未保存过时由服务端按首位已通过化妆师资料自动生成。
        </div>
        <el-input v-model="defaultDataText" type="textarea" :rows="18" class="ai-templates__json" />
      </div>
      <template #footer>
        <el-button @click="defaultDataVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="defaultDataSaving"
          :disabled="!auth.canManage || defaultDataLoading"
          @click="saveDefaultData"
        >
          保存
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="testDialogVisible"
      title="测试生成结果"
      width="720px"
      :close-on-click-modal="false"
    >
      <template v-if="testResult">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="模板">
            {{ testResult.templateId }} · {{ testResult.templateVersion }}
          </el-descriptions-item>
          <el-descriptions-item label="模型">{{ testResult.model }}</el-descriptions-item>
          <el-descriptions-item label="标题">{{ testResult.pageTitle }}</el-descriptions-item>
          <el-descriptions-item label="耗时">{{ testResult.latencyMs }} ms</el-descriptions-item>
          <el-descriptions-item label="Token">
            {{ testResult.tokens.totalTokens }}（入 {{ testResult.tokens.promptTokens }} / 出
            {{ testResult.tokens.completionTokens }}）
          </el-descriptions-item>
          <el-descriptions-item label="产物">
            <el-button link type="primary" @click="openTestFile(testResult.pdf.url)">
              PDF #{{ testResult.pdf.fileId }}
            </el-button>
            <el-button link type="primary" @click="openTestFile(testResult.html.url)">
              HTML #{{ testResult.html.fileId }}
            </el-button>
          </el-descriptions-item>
        </el-descriptions>
        <div v-if="testResult.warnings.length" class="ai-templates__warnings">
          <div v-for="(warning, index) in testResult.warnings" :key="index">· {{ warning }}</div>
        </div>
      </template>
      <template #footer>
        <el-button @click="testDialogVisible = false">关闭</el-button>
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

  &__actions {
    display: flex;
    flex-shrink: 0;
    gap: var(--space-sm);
  }

  &__json {
    margin-top: var(--space-sm);

    :deep(textarea) {
      font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
      font-size: 12px;
      line-height: 1.6;
    }
  }

  &__warnings {
    margin-top: var(--space-md);
    color: var(--color-warning, #b45309);
    font-size: 12px;
    line-height: 1.7;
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
