<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import {
  FEEDBACK_TYPE_OPTIONS,
  STATUS_OPTIONS,
  fetchFeedbackDetail,
  fetchFeedbacks,
  handleFeedback,
  type AdminFeedbackDetail,
  type AdminFeedbackItem,
} from '@/api/admin'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const loading = ref(false)
const list = ref<AdminFeedbackItem[]>([])
const counts = ref<Record<string, number>>({})
const total = ref(0)
const query = reactive({
  page: 1,
  size: 20,
  status: '' as '' | 'pending' | 'handled' | 'ignored',
  type: '' as '' | 'bug' | 'account' | 'order' | 'content' | 'other',
  keyword: '',
})

const statusTabs = computed(() => [
  { value: '', label: '全部', count: counts.value.all ?? 0 },
  ...STATUS_OPTIONS.feedback.map((item) => ({
    value: item.value,
    label: item.label,
    count: counts.value[item.value] ?? 0,
  })),
])

const statusTag: Record<string, string> = {
  pending: 'warning',
  handled: 'success',
  ignored: 'info',
}

const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref<AdminFeedbackDetail | null>(null)
const previewUrls = computed(() =>
  (detail.value?.images || []).map((image) => image.url).filter((url): url is string => Boolean(url)),
)

async function load() {
  loading.value = true
  try {
    const data = await fetchFeedbacks({
      page: query.page,
      size: query.size,
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.keyword ? { keyword: query.keyword } : {}),
    })
    list.value = data.list
    total.value = data.total
    counts.value = data.counts || {}
  } finally {
    loading.value = false
  }
}

function handleTab(value: string) {
  query.status = value as typeof query.status
  query.page = 1
  load()
}

function search() {
  query.page = 1
  load()
}

function reset() {
  query.status = ''
  query.type = ''
  query.keyword = ''
  query.page = 1
  load()
}

async function openDetail(row: AdminFeedbackItem) {
  detail.value = null
  detailVisible.value = true
  detailLoading.value = true
  try {
    detail.value = await fetchFeedbackDetail(row.id)
  } finally {
    detailLoading.value = false
  }
}

async function updateStatus(row: AdminFeedbackItem, action: 'handled' | 'ignored') {
  const label = action === 'handled' ? '已处理' : '已忽略'
  let note = ''
  try {
    const result = await ElMessageBox.prompt(
      `确认将该反馈标记为「${label}」？可补充处理说明，方便后续追溯。`,
      `标记${label}`,
      {
        confirmButtonText: '确认',
        cancelButtonText: '取消',
        inputPlaceholder: '处理说明（选填）',
      },
    )
    note = result.value || ''
  } catch {
    return
  }

  try {
    await handleFeedback(row.id, { action, ...(note ? { note } : {}) })
    ElMessage.success(`已标记为${label}`)
    await load()
    if (detailVisible.value && detail.value?.id === row.id) {
      detail.value = await fetchFeedbackDetail(row.id)
    }
  } catch (error) {
    ElMessage.error((error as Error)?.message || '操作失败')
  }
}

function statusLabel(value: string) {
  return STATUS_OPTIONS.feedback.find((item) => item.value === value)?.label || value
}

onMounted(load)
</script>

<template>
  <div class="page-card">
    <div class="toolbar">
      <el-radio-group :model-value="query.status" @update:model-value="handleTab">
        <el-radio-button v-for="tab in statusTabs" :key="tab.value" :value="tab.value">
          {{ tab.label }}（{{ tab.count }}）
        </el-radio-button>
      </el-radio-group>

      <div class="toolbar__right">
        <el-select v-model="query.type" placeholder="反馈类型" clearable style="width: 140px" @change="search">
          <el-option v-for="item in FEEDBACK_TYPE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <el-input
          v-model="query.keyword"
          placeholder="内容 / 用户昵称关键字"
          clearable
          style="width: 220px"
          @keyup.enter="search"
        />
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
      </div>
    </div>

    <el-table v-loading="loading" :data="list" row-key="id" style="width: 100%">
      <el-table-column prop="id" label="编号" width="70" />
      <el-table-column label="类型" width="110">
        <template #default="{ row }">{{ row.typeLabel }}</template>
      </el-table-column>
      <el-table-column label="提交用户" min-width="140">
        <template #default="{ row }">
          <div>{{ row.user.nickname }}</div>
          <div class="muted-text">{{ row.user.role || '未选身份' }}</div>
        </template>
      </el-table-column>
      <el-table-column prop="content" label="反馈内容" min-width="280" show-overflow-tooltip />
      <el-table-column label="图片" width="80">
        <template #default="{ row }">{{ row.imageCount ? `${row.imageCount} 张` : '—' }}</template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="statusTag[row.status] || 'info'" effect="light">
            {{ statusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="提交时间" width="170">
        <template #default="{ row }">{{ new Date(row.createdAt).toLocaleString() }}</template>
      </el-table-column>
      <el-table-column label="操作" width="180" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDetail(row)">详情</el-button>
          <template v-if="auth.canManage && row.status === 'pending'">
            <el-button link type="success" @click="updateStatus(row, 'handled')">处理</el-button>
            <el-button link type="info" @click="updateStatus(row, 'ignored')">忽略</el-button>
          </template>
        </template>
      </el-table-column>
    </el-table>

    <div class="pager">
      <el-pagination
        v-model:current-page="query.page"
        v-model:page-size="query.size"
        :total="total"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        @current-change="load"
        @size-change="search"
      />
    </div>

    <el-dialog v-model="detailVisible" title="意见反馈详情" width="720px">
      <div v-loading="detailLoading" class="detail">
        <template v-if="detail">
          <el-descriptions :column="2" border>
            <el-descriptions-item label="编号">{{ detail.id }}</el-descriptions-item>
            <el-descriptions-item label="类型">{{ detail.typeLabel }}</el-descriptions-item>
            <el-descriptions-item label="提交用户">{{ detail.user.nickname }}</el-descriptions-item>
            <el-descriptions-item label="账号状态">{{ detail.user.status }}</el-descriptions-item>
            <el-descriptions-item label="身份">{{ detail.user.role || '未选身份' }}</el-descriptions-item>
            <el-descriptions-item label="状态">{{ statusLabel(detail.status) }}</el-descriptions-item>
            <el-descriptions-item label="提交时间">{{ new Date(detail.createdAt).toLocaleString() }}</el-descriptions-item>
            <el-descriptions-item label="处理备注">{{ detail.handleResult || '—' }}</el-descriptions-item>
          </el-descriptions>

          <div class="detail__section">
            <div class="detail__label">反馈内容</div>
            <div class="detail__content">{{ detail.content }}</div>
          </div>

          <div v-if="previewUrls.length" class="detail__section">
            <div class="detail__label">附件图片</div>
            <div class="detail__images">
              <el-image
                v-for="(url, index) in previewUrls"
                :key="url"
                :src="url"
                :preview-src-list="previewUrls"
                :initial-index="index"
                fit="cover"
                class="detail__image"
              />
            </div>
          </div>
        </template>
        <el-empty v-else-if="!detailLoading" description="反馈不存在" />
      </div>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  flex-wrap: wrap;
  margin-bottom: var(--space-md);

  &__right {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
  }
}

.muted-text {
  color: var(--color-text-secondary);
  font-size: 12px;
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-md);
}

.detail {
  min-height: 120px;

  &__section {
    margin-top: var(--space-md);
  }

  &__label {
    margin-bottom: var(--space-sm);
    color: var(--color-text-secondary);
    font-size: 13px;
  }

  &__content {
    padding: var(--space-md);
    border-radius: var(--radius-sm);
    background: var(--color-bg-page);
    line-height: 1.7;
    white-space: pre-wrap;
  }

  &__images {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
  }

  &__image {
    width: 100px;
    height: 100px;
    border-radius: var(--radius-sm);
  }
}
</style>
