<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'
import {
  adjustPoints,
  fetchPointDetail,
  fetchPoints,
  type AdminPointDetail,
  type AdminPointItem,
} from '@/api/admin'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const loading = ref(false)
const list = ref<AdminPointItem[]>([])
const total = ref(0)
const query = reactive({
  page: 1,
  size: 20,
  status: '' as '' | 'active' | 'disabled',
  keyword: '',
})

const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref<AdminPointDetail | null>(null)

const adjustVisible = ref(false)
const adjustSaving = ref(false)
const adjustTarget = ref<AdminPointItem | null>(null)
const adjustForm = reactive({ delta: 0, reason: '' })

function display(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

function formatTime(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString() : '—'
}

async function load() {
  loading.value = true
  try {
    const data = await fetchPoints({
      page: query.page,
      size: query.size,
      ...(query.status ? { status: query.status } : {}),
      ...(query.keyword ? { keyword: query.keyword } : {}),
    })
    list.value = data.list
    total.value = data.total
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  load()
}

function reset() {
  query.status = ''
  query.keyword = ''
  query.page = 1
  load()
}

async function openDetail(userId: number) {
  detailVisible.value = true
  detailLoading.value = true
  detail.value = null
  try {
    detail.value = await fetchPointDetail(userId)
  } catch {
    ElMessage.error('加载积分详情失败')
  } finally {
    detailLoading.value = false
  }
}

function openAdjust(row: AdminPointItem) {
  adjustTarget.value = row
  adjustForm.delta = 0
  adjustForm.reason = ''
  adjustVisible.value = true
}

async function submitAdjust() {
  if (!adjustTarget.value) return
  const delta = Number(adjustForm.delta)
  if (!Number.isInteger(delta) || delta === 0) {
    ElMessage.warning('积分变动必须是非零整数')
    return
  }
  const reason = adjustForm.reason.trim()
  if (reason.length < 2) {
    ElMessage.warning('请填写至少 2 个字的调整原因')
    return
  }

  adjustSaving.value = true
  try {
    await adjustPoints(adjustTarget.value.userId, { delta, reason })
    ElMessage.success('积分已调整')
    adjustVisible.value = false
    const userId = adjustTarget.value.userId
    await load()
    if (detailVisible.value) await openDetail(userId)
  } finally {
    adjustSaving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page-card">
    <div class="toolbar">
      <div class="toolbar__hint">通用积分（新用户默认 100 分，artist / customer 共用）</div>
      <div class="toolbar__right">
        <el-select v-model="query.status" placeholder="账号状态" clearable style="width: 130px" @change="search">
          <el-option label="正常" value="active" />
          <el-option label="已禁用" value="disabled" />
        </el-select>
        <el-input
          v-model="query.keyword"
          placeholder="昵称 / OpenID / 姓名"
          clearable
          style="width: 220px"
          @keyup.enter="search"
        />
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
      </div>
    </div>

    <el-table v-loading="loading" :data="list" row-key="userId" style="width: 100%">
      <el-table-column prop="userId" label="用户 ID" width="90" />
      <el-table-column label="昵称" min-width="140">
        <template #default="{ row }">{{ row.nickname || row.customerNickname || row.artistName || '—' }}</template>
      </el-table-column>
      <el-table-column label="姓名 / 客户昵称" min-width="140">
        <template #default="{ row }">{{ row.artistName || row.customerNickname || '—' }}</template>
      </el-table-column>
      <el-table-column label="积分" width="100">
        <template #default="{ row }">
          <el-tag :type="row.points >= 100 ? 'success' : 'warning'" effect="light">{{ row.points }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="90">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'danger'" effect="light">
            {{ row.status === 'active' ? '正常' : '已禁用' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="注册时间" width="170">
        <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="150" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDetail(row.userId)">详情</el-button>
          <el-button v-if="auth.canManage" link type="warning" @click="openAdjust(row)">调整</el-button>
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
  </div>

  <el-drawer v-model="detailVisible" title="积分详情" size="600px" destroy-on-close>
    <div v-if="detailLoading" class="detail-loading">加载中...</div>
    <template v-else-if="detail">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="用户 ID">{{ detail.userId }}</el-descriptions-item>
        <el-descriptions-item label="当前积分">
          <el-tag :type="detail.points >= 100 ? 'success' : 'warning'" effect="light">{{ detail.points }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="昵称">{{ display(detail.nickname) }}</el-descriptions-item>
        <el-descriptions-item label="化妆师姓名">{{ display(detail.artistName) }}</el-descriptions-item>
        <el-descriptions-item label="客户昵称">{{ display(detail.customerNickname) }}</el-descriptions-item>
        <el-descriptions-item label="账号状态">{{ detail.status === 'active' ? '正常' : '已禁用' }}</el-descriptions-item>
        <el-descriptions-item label="OpenID" :span="2" class="detail-value">{{ display(detail.openid) }}</el-descriptions-item>
        <el-descriptions-item label="注册时间">{{ formatTime(detail.createdAt) }}</el-descriptions-item>
        <el-descriptions-item label="最近登录">{{ formatTime(detail.lastLoginAt) }}</el-descriptions-item>
      </el-descriptions>

      <div class="drawer__section">
        <div class="drawer__title">积分流水（最近 50 条）</div>
        <el-table :data="detail.logs" size="small">
          <el-table-column label="时间" width="170">
            <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="变动" width="90">
            <template #default="{ row }">
              <span :class="row.delta > 0 ? 'point-up' : 'point-down'">
                {{ row.delta > 0 ? `+${row.delta}` : row.delta }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="balance" label="余额" width="80" />
          <el-table-column prop="reason" label="原因" min-width="140" />
          <el-table-column prop="operator" label="操作人" width="100" />
        </el-table>
        <el-empty v-if="!detail.logs.length" description="暂无流水" :image-size="60" />
      </div>
    </template>
    <div v-else class="detail-loading">暂无数据</div>
  </el-drawer>

  <el-dialog v-model="adjustVisible" title="调整积分" width="440px">
    <div v-if="adjustTarget" class="adjust-target">
      用户 {{ adjustTarget.userId }} · 当前 {{ adjustTarget.points }} 分
    </div>
    <el-form label-width="90px">
      <el-form-item label="积分变动" required>
        <el-input-number v-model="adjustForm.delta" :step="10" :min="-100000" :max="100000" style="width: 100%" />
        <div class="form-tip">正数增加，负数扣减；不能扣成负数</div>
      </el-form-item>
      <el-form-item label="调整原因" required>
        <el-input v-model="adjustForm.reason" type="textarea" :rows="3" maxlength="128" placeholder="请填写调整原因" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="adjustVisible = false">取消</el-button>
      <el-button type="primary" :loading="adjustSaving" @click="submitAdjust">确认调整</el-button>
    </template>
  </el-dialog>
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

  &__hint {
    font-weight: 500;
  }
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-md);
}

.drawer__section {
  margin-top: 20px;
}

.drawer__title {
  margin-bottom: 8px;
  font-weight: 600;
}

.detail-loading {
  padding: 40px 0;
  color: var(--el-text-color-secondary);
  text-align: center;
}

.detail-value {
  word-break: break-all;
}

.adjust-target {
  margin-bottom: 16px;
  color: var(--el-text-color-secondary);
}

.form-tip {
  margin-top: 4px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.point-up {
  color: var(--el-color-success);
}

.point-down {
  color: var(--el-color-danger);
}
</style>
