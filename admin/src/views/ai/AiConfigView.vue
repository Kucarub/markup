<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import {
  fetchAiConfig,
  testAiConnection,
  updateAiConfig,
  type AiConfigInfo,
  type AiTestResult,
} from '@/api/admin'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const loading = ref(false)
const saving = ref(false)
const testing = ref(false)
const info = ref<AiConfigInfo | null>(null)
const testResult = ref<AiTestResult | null>(null)
const clearKey = ref(false)
const form = reactive({
  model: 'deepseek-chat',
  baseURL: 'https://api.deepseek.com',
  apiKey: '',
})

const MODEL_OPTIONS = ['deepseek-chat', 'deepseek-reasoner']
const sourceLabel = computed(() => (info.value?.source === 'database' ? '后台配置' : '环境变量'))

async function load() {
  loading.value = true
  try {
    info.value = await fetchAiConfig()
    form.model = info.value.model
    form.baseURL = info.value.baseURL
    form.apiKey = ''
    clearKey.value = false
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!auth.canManage) return
  saving.value = true
  try {
    const payload: { model: string; baseURL: string; apiKey?: string } = {
      model: form.model,
      baseURL: form.baseURL,
    }
    if (clearKey.value) {
      payload.apiKey = ''
    } else if (form.apiKey.trim()) {
      payload.apiKey = form.apiKey.trim()
    }
    info.value = await updateAiConfig(payload)
    form.apiKey = ''
    clearKey.value = false
    ElMessage.success('AI 配置已保存，立即生效')
  } finally {
    saving.value = false
  }
}

function markClearKey() {
  clearKey.value = true
  form.apiKey = ''
}

async function runTest() {
  testing.value = true
  testResult.value = null
  try {
    testResult.value = await testAiConnection()
    ElMessage.success('AI 连接测试成功')
  } finally {
    testing.value = false
  }
}

onMounted(load)
</script>

<template>
  <div v-loading="loading" class="page-card ai-config">
    <div class="ai-config__head">
      <div>
        <h2>AI 模型配置</h2>
        <p>配置保存在服务端并即时生效；API Key 加密存储，页面只展示掩码。</p>
      </div>
      <div class="ai-config__badges">
        <el-tag :type="info?.apiKeyConfigured ? 'success' : 'warning'" effect="light">
          {{ info?.apiKeyConfigured ? '密钥已配置' : '密钥未配置' }}
        </el-tag>
        <el-tag type="info" effect="plain">来源：{{ sourceLabel }}</el-tag>
      </div>
    </div>

    <el-alert
      class="ai-config__notice"
      type="info"
      :closable="false"
      show-icon
      title="环境变量作为兜底配置；一旦在这里保存过配置，后续 AI 调用会优先使用后台配置。"
    />

    <el-form label-width="120px" class="ai-config__form">
      <el-form-item label="模型">
        <el-select
          v-model="form.model"
          filterable
          allow-create
          default-first-option
          placeholder="选择或输入模型名"
          :disabled="!auth.canManage"
          style="width: 100%"
        >
          <el-option v-for="model in MODEL_OPTIONS" :key="model" :label="model" :value="model" />
        </el-select>
        <div class="ai-config__hint">常用模型：deepseek-chat（通用）、deepseek-reasoner（推理）</div>
      </el-form-item>

      <el-form-item label="Base URL">
        <el-input v-model="form.baseURL" :disabled="!auth.canManage" placeholder="https://api.deepseek.com" />
      </el-form-item>

      <el-form-item label="API Key">
        <el-input
          v-model="form.apiKey"
          type="password"
          show-password
          :disabled="!auth.canManage"
          :placeholder="
            info?.apiKeyConfigured
              ? '已配置，留空表示不修改；输入新密钥将覆盖'
              : '请输入 DeepSeek API Key'
          "
          @input="clearKey = false"
        />
        <div class="ai-config__hint">
          当前掩码：{{ info?.apiKeyMask || '—' }}
          <span v-if="clearKey" class="ai-config__danger">保存后将清空已配置密钥</span>
        </div>
      </el-form-item>
    </el-form>

    <div class="ai-config__actions">
      <el-button type="primary" :loading="saving" :disabled="!auth.canManage" @click="save">
        保存配置
      </el-button>
      <el-button
        :loading="testing"
        :disabled="!auth.canManage || !info?.apiKeyConfigured"
        @click="runTest"
      >
        测试连接
      </el-button>
      <el-button
        v-if="info?.apiKeyConfigured"
        type="danger"
        plain
        :disabled="!auth.canManage"
        @click="markClearKey"
      >
        清空密钥
      </el-button>
    </div>

    <el-alert
      v-if="testResult"
      class="ai-config__result"
      type="success"
      :closable="false"
      show-icon
      :title="`连接成功 · ${testResult.model} · ${testResult.latencyMs}ms`"
      :description="testResult.preview || '无返回内容'"
    />
  </div>
</template>

<style scoped lang="scss">
.ai-config {
  max-width: 860px;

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

  &__badges {
    display: flex;
    gap: var(--space-sm);
    flex: 0 0 auto;
  }

  &__notice {
    margin-bottom: var(--space-lg);
  }

  &__form {
    max-width: 720px;
  }

  &__hint {
    margin-top: 4px;
    color: var(--color-text-secondary);
    font-size: 12px;
    line-height: 1.5;
  }

  &__danger {
    margin-left: var(--space-sm);
    color: var(--color-danger);
  }

  &__actions {
    display: flex;
    gap: var(--space-sm);
    padding-left: 120px;
  }

  &__result {
    margin-top: var(--space-lg);
  }
}
</style>
