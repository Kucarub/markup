<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'
import {
  fetchUserDetail,
  fetchUserPosterJson,
  fetchUsers,
  setUserStatus,
  type AdminUserDetail,
  type AdminUserItem,
} from '@/api/admin'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const loading = ref(false)
const list = ref<AdminUserItem[]>([])
const total = ref(0)
const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref<AdminUserDetail | null>(null)
const posterVisible = ref(false)
const posterLoading = ref(false)
const posterText = ref('')
const query = reactive({
  page: 1,
  size: 20,
  status: '' as '' | 'active' | 'disabled',
  keyword: '',
})

async function load() {
  loading.value = true
  try {
    const data = await fetchUsers({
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

function display(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.length ? value.join('、') : '—'
  if (typeof value === 'boolean') return value ? '是' : '否'
  return String(value)
}

function formatTime(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString() : '—'
}

function formatEvents(value: unknown): string {
  if (!Array.isArray(value) || !value.length) return '—'
  return value
    .map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item)))
    .join('；')
}

async function openDetail(row: AdminUserItem) {
  detailVisible.value = true
  detailLoading.value = true
  detail.value = null
  try {
    detail.value = await fetchUserDetail(row.userId)
  } catch {
    ElMessage.error('加载用户详情失败')
  } finally {
    detailLoading.value = false
  }
}

async function openPosterJson(row: AdminUserItem) {
  posterVisible.value = true
  posterLoading.value = true
  posterText.value = ''
  try {
    const data = await fetchUserPosterJson(row.userId)
    posterText.value = JSON.stringify(data, null, 2)
  } catch {
    posterVisible.value = false
  } finally {
    posterLoading.value = false
  }
}

async function toggleStatus(row: AdminUserItem) {
  const disabling = row.status === 'active'
  try {
    let reason: string | undefined
    if (disabling) {
      const result = await ElMessageBox.prompt(
        `封禁后该账号将无法登录与操作，请填写原因（至少 2 个字）`,
        '封禁账号',
        {
          confirmButtonText: '确认封禁',
          cancelButtonText: '取消',
          inputPattern: /^.{2,}$/,
          inputErrorMessage: '请填写至少 2 个字的原因',
        },
      )
      reason = result.value
    } else {
      await ElMessageBox.confirm('确认解封该账号？', '解封账号', {
        confirmButtonText: '解封',
        cancelButtonText: '取消',
      })
    }
    await setUserStatus(row.userId, { status: disabling ? 'disabled' : 'active', reason })
    ElMessage.success(disabling ? '已封禁' : '已解封')
    await load()
  } catch {
    // 取消或错误
  }
}

onMounted(load)
</script>

<template>
  <div class="page-card">
    <div class="toolbar">
      <div class="toolbar__hint">全部用户（{{ total }}）</div>

      <div class="toolbar__right">
        <el-select v-model="query.status" placeholder="账号状态" clearable style="width: 130px" @change="search">
          <el-option label="正常" value="active" />
          <el-option label="已禁用" value="disabled" />
        </el-select>
        <el-input
          v-model="query.keyword"
          placeholder="昵称 / 姓名 / 城市"
          clearable
          style="width: 200px"
          @keyup.enter="search"
        />
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
      </div>
    </div>

    <el-table v-loading="loading" :data="list" row-key="userId" style="width: 100%">
      <el-table-column prop="userId" label="用户 ID" width="90" />
      <el-table-column label="昵称" min-width="130">
        <template #default="{ row }">{{ row.nickname || row.customer?.nickname || '—' }}</template>
      </el-table-column>
      <el-table-column label="姓名" min-width="120">
        <template #default="{ row }">{{ row.artist?.name || '—' }}</template>
      </el-table-column>
      <el-table-column label="身份" min-width="130">
        <template #default="{ row }">
          <span v-if="row.artist || row.customer" class="identity-tags">
            <el-tag v-if="row.artist" effect="light" type="primary" size="small">化妆师</el-tag>
            <el-tag v-if="row.customer" effect="light" type="info" size="small">客户</el-tag>
          </span>
          <span v-else>—</span>
        </template>
      </el-table-column>
      <el-table-column label="发布需求" width="100">
        <template #default="{ row }">{{ row.publishedDemands }}</template>
      </el-table-column>
      <el-table-column label="完成需求" width="100">
        <template #default="{ row }">{{ row.completedDemands }}</template>
      </el-table-column>
      <el-table-column label="城市" width="100">
        <template #default="{ row }">{{ row.artist?.city || row.customer?.city || '—' }}</template>
      </el-table-column>
      <el-table-column label="手机号" width="130">
        <template #default="{ row }">{{ row.phoneMasked || '—' }}</template>
      </el-table-column>
      <el-table-column label="信用分" width="100">
        <template #default="{ row }">
          <span v-if="row.credit">{{ row.credit.score }}（{{ row.credit.level }}）</span>
          <span v-else class="text-secondary">—</span>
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
        <template #default="{ row }">{{ new Date(row.createdAt).toLocaleString() }}</template>
      </el-table-column>
      <el-table-column label="操作" width="230" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDetail(row)">详情</el-button>
          <el-button v-if="row.artist" link type="primary" @click="openPosterJson(row)">
            JSON 详情
          </el-button>
          <el-button
            v-if="auth.canManage"
            link
            :type="row.status === 'active' ? 'danger' : 'success'"
            @click="toggleStatus(row)"
          >
            {{ row.status === 'active' ? '封禁' : '解封' }}
          </el-button>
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

  <el-drawer v-model="detailVisible" title="用户详情" size="620px" destroy-on-close>
    <div v-if="detailLoading" class="detail-loading">加载中...</div>
    <template v-else-if="detail">
      <div class="drawer__section">
        <div class="drawer__title">账号信息</div>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="用户 ID">{{ detail.userId }}</el-descriptions-item>
          <el-descriptions-item label="身份">
            {{ [detail.artist ? '化妆师' : '', detail.customer ? '客户' : ''].filter(Boolean).join(' / ') || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="昵称">{{ display(detail.nickname) }}</el-descriptions-item>
          <el-descriptions-item label="账号状态">{{ detail.status === 'active' ? '正常' : '已禁用' }}</el-descriptions-item>
          <el-descriptions-item label="手机号">{{ display(detail.phoneMasked) }}</el-descriptions-item>
          <el-descriptions-item label="最近登录">{{ formatTime(detail.lastLoginAt) }}</el-descriptions-item>
          <el-descriptions-item label="OpenID" :span="2" class="detail-value">{{ display(detail.openid) }}</el-descriptions-item>
          <el-descriptions-item label="UnionID" :span="2" class="detail-value">{{ display(detail.unionid) }}</el-descriptions-item>
          <el-descriptions-item label="头像地址" :span="2" class="detail-value">{{ display(detail.avatarUrl) }}</el-descriptions-item>
          <el-descriptions-item label="注册时间">{{ formatTime(detail.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="更新时间">{{ formatTime(detail.updatedAt) }}</el-descriptions-item>
        </el-descriptions>
      </div>

      <div class="drawer__section">
        <div class="drawer__title">信用与业务数据</div>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="信用分">
            {{ detail.credit ? `${detail.credit.score}（${detail.credit.level}）` : '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="作品数">{{ detail.counts.portfolios }}</el-descriptions-item>
          <el-descriptions-item label="发布需求">{{ detail.counts.publishedDemands }}</el-descriptions-item>
          <el-descriptions-item label="完成需求">{{ detail.counts.completedDemands }}</el-descriptions-item>
          <el-descriptions-item label="响应数">{{ detail.counts.responses }}</el-descriptions-item>
          <el-descriptions-item label="服务记录">{{ detail.counts.serviceOrders }}</el-descriptions-item>
          <el-descriptions-item label="通知数">{{ detail.counts.notifications }}</el-descriptions-item>
          <el-descriptions-item label="举报数">{{ detail.counts.reports }}</el-descriptions-item>
          <el-descriptions-item label="信用变动" :span="2">
            {{ formatEvents(detail.credit?.events) }}
          </el-descriptions-item>
        </el-descriptions>
      </div>

      <div v-if="detail.artist" class="drawer__section">
        <div class="drawer__title">化妆师资料</div>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="档案 ID">{{ detail.artist.id }}</el-descriptions-item>
          <el-descriptions-item label="姓名">{{ display(detail.artist.name) }}</el-descriptions-item>
          <el-descriptions-item label="城市 / 区域">
            {{ display([detail.artist.city, detail.artist.district].filter(Boolean).join(' · ')) }}
          </el-descriptions-item>
          <el-descriptions-item label="从业年限">{{ detail.artist.years }} 年</el-descriptions-item>
          <el-descriptions-item label="审核状态">{{ display(detail.artist.status) }}</el-descriptions-item>
          <el-descriptions-item label="资料完善">{{ display(detail.artist.profileCompleted) }}</el-descriptions-item>
          <el-descriptions-item label="擅长风格" :span="2">{{ display(detail.artist.styles) }}</el-descriptions-item>
          <el-descriptions-item label="个人简介" :span="2">{{ display(detail.artist.intro) }}</el-descriptions-item>
          <el-descriptions-item label="驳回原因" :span="2">{{ display(detail.artist.rejectReason) }}</el-descriptions-item>
          <el-descriptions-item label="身份证">{{ display(detail.artist.idCardMasked) }}</el-descriptions-item>
          <el-descriptions-item label="位置坐标">
            {{ detail.artist.lat === null && detail.artist.lng === null ? '—' : `${detail.artist.lat}, ${detail.artist.lng}` }}
          </el-descriptions-item>
          <el-descriptions-item label="审核时间">{{ formatTime(detail.artist.auditAt) }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ formatTime(detail.artist.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="更新时间" :span="2">{{ formatTime(detail.artist.updatedAt) }}</el-descriptions-item>
        </el-descriptions>
      </div>

      <div v-if="detail.customer" class="drawer__section">
        <div class="drawer__title">客户资料</div>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="档案 ID">{{ detail.customer.id }}</el-descriptions-item>
          <el-descriptions-item label="昵称">{{ display(detail.customer.nickname) }}</el-descriptions-item>
          <el-descriptions-item label="城市 / 区域">
            {{ display([detail.customer.city, detail.customer.district].filter(Boolean).join(' · ')) }}
          </el-descriptions-item>
          <el-descriptions-item label="档案状态">{{ display(detail.customer.status) }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ formatTime(detail.customer.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="更新时间">{{ formatTime(detail.customer.updatedAt) }}</el-descriptions-item>
        </el-descriptions>
      </div>
    </template>
    <div v-else class="detail-loading">暂无数据</div>
  </el-drawer>

  <el-dialog v-model="posterVisible" title="JSON 详情" width="760px" destroy-on-close>
    <div v-loading="posterLoading" class="poster-json">
      <pre v-if="posterText">{{ posterText }}</pre>
    </div>
    <template #footer>
      <el-button @click="posterVisible = false">关闭</el-button>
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

.identity-tags :deep(.el-tag + .el-tag) {
  margin-left: 4px;
}

.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-md);
}

.drawer__section + .drawer__section {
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

.poster-json {
  min-height: 120px;

  pre {
    margin: 0;
    max-height: 60vh;
    overflow: auto;
    padding: 12px;
    background: var(--el-fill-color-light);
    border-radius: 6px;
    font-size: 12px;
    line-height: 1.6;
    white-space: pre-wrap;
    word-break: break-all;
  }
}
</style>
