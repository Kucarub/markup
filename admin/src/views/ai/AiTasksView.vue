<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { fetchAiTasks, type AiGenerationTaskItem } from '@/api/admin'

const loading = ref(false)
const items = ref<AiGenerationTaskItem[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const query = reactive({ userId: '', scene: '', status: '' })

const SCENE_OPTIONS = [{ value: 'brochure_a4', label: 'A4 宣传册' }]

const STATUS_OPTIONS = [
  { value: 'queued', label: '排队中', tag: 'info' },
  { value: 'running', label: '执行中', tag: 'warning' },
  { value: 'succeeded', label: '成功', tag: 'success' },
  { value: 'failed', label: '失败', tag: 'danger' },
]

const STEP_LABEL: Record<string, string> = {
  profile: '资料读取',
  html: 'HTML 生成',
  pdf: 'PDF 渲染',
  done: '完成',
}

function tagType(status: string) {
  return STATUS_OPTIONS.find((item) => item.value === status)?.tag || 'info'
}

function statusLabel(status: string) {
  return STATUS_OPTIONS.find((item) => item.value === status)?.label || status
}

async function load() {
  loading.value = true
  try {
    const result = await fetchAiTasks({
      page: page.value,
      pageSize: pageSize.value,
      ...(query.userId ? { userId: Number(query.userId) } : {}),
      ...(query.scene ? { scene: query.scene } : {}),
      ...(query.status ? { status: query.status } : {}),
    })
    items.value = result.items
    total.value = result.total
  } finally {
    loading.value = false
  }
}

function search() {
  page.value = 1
  void load()
}

function resetQuery() {
  query.userId = ''
  query.scene = ''
  query.status = ''
  search()
}

onMounted(load)
</script>

<template>
  <div v-loading="loading" class="page-card ai-tasks">
    <div class="ai-tasks__head">
      <div>
        <h2>AI 生成任务</h2>
        <p>查看任务状态、步骤耗时与产物；A4 宣传册使用文本模型排版，产物为 PDF 与 HTML 快照。</p>
      </div>
    </div>

    <div class="ai-tasks__filters">
      <el-input v-model="query.userId" clearable placeholder="用户 ID" style="width: 140px" />
      <el-select v-model="query.scene" clearable placeholder="全部场景" style="width: 180px">
        <el-option v-for="item in SCENE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
      </el-select>
      <el-select v-model="query.status" clearable placeholder="全部状态" style="width: 140px">
        <el-option v-for="item in STATUS_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
      </el-select>
      <el-button type="primary" @click="search">查询</el-button>
      <el-button @click="resetQuery">重置</el-button>
    </div>

    <el-table :data="items" border stripe>
      <el-table-column prop="id" label="ID" width="70" />
      <el-table-column label="用户" width="140">
        <template #default="{ row }">
          {{ row.user?.nickname || `用户 ${row.userId}` }}
        </template>
      </el-table-column>
      <el-table-column label="场景" width="130">
        <template #default="{ row }">
          {{ SCENE_OPTIONS.find((item) => item.value === row.scene)?.label || row.scene }}
        </template>
      </el-table-column>
      <el-table-column prop="templateVersion" label="模板版本" width="150" />
      <el-table-column prop="provider" label="Provider" width="100" />
      <el-table-column prop="model" label="模型" width="130" show-overflow-tooltip />
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="tagType(row.status)" effect="plain">{{ statusLabel(row.status) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="标识" width="90">
        <template #default="{ row }">
          <el-tag type="warning" effect="plain">
            {{ row.scene === 'brochure_a4' ? 'AI 辅助排版' : 'AI 生成' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="步骤" width="110">
        <template #default="{ row }">{{ STEP_LABEL[row.step || ''] || row.step || '—' }}</template>
      </el-table-column>
      <el-table-column prop="tokens" label="Token" width="90" />
      <el-table-column prop="latencyMs" label="耗时(ms)" width="110" />
      <el-table-column label="产物" min-width="180">
        <template #default="{ row }">
          <div v-if="row.resultUrls?.length" class="ai-tasks__results">
            <el-image
              v-for="item in row.resultUrls.filter((url) => url.mimeType.startsWith('image/'))"
              :key="item.fileId"
              :src="item.url"
              :preview-src-list="row.resultUrls.map((url: { url: string }) => url.url)"
              preview-teleported
              fit="cover"
              class="ai-tasks__thumb"
            />
            <a
              v-for="item in row.resultUrls.filter((url) => url.mimeType === 'application/pdf')"
              :key="item.fileId"
              :href="item.url"
              target="_blank"
            >
              查看 PDF
            </a>
            <a
              v-for="item in row.resultUrls.filter((url) => url.mimeType.startsWith('text/html'))"
              :key="item.fileId"
              :href="item.url"
              target="_blank"
            >
              查看 HTML
            </a>
          </div>
          <span v-else>—</span>
        </template>
      </el-table-column>
      <el-table-column prop="error" label="失败原因" min-width="200" show-overflow-tooltip />
      <el-table-column prop="traceId" label="TraceId" min-width="180" show-overflow-tooltip />
      <el-table-column prop="createdAt" label="创建时间" width="170" />
    </el-table>

    <el-pagination
      v-model:current-page="page"
      v-model:page-size="pageSize"
      :total="total"
      layout="total, sizes, prev, pager, next"
      @current-change="load"
      @size-change="search"
    />
  </div>
</template>

<style scoped lang="scss">
.ai-tasks {
  &__head {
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

  &__results {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
  }

  &__thumb {
    width: 48px;
    height: 48px;
    border-radius: 6px;
  }
}
</style>
