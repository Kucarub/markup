<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import {
  fetchAiConfig,
  testAiConnection,
  updateAiConfig,
  type AiConfigInfo,
  type AiProvider,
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
  provider: 'deepseek' as AiProvider,
  model: 'deepseek-chat',
  baseURL: 'https://api.deepseek.com',
  apiKey: '',
})

const PROVIDER_OPTIONS: Array<{ value: AiProvider; label: string }> = [
  { value: 'deepseek', label: 'DeepSeek（文本对话 / A4 排版）' },
  { value: 'zhipu', label: 'Z.AI / 智谱（旧 Python 能力服务，非 A4 主链路）' },
  { value: 'openai', label: 'OpenAI 兼容（P1 骨架，未启用）' },
  { value: 'tongyi', label: '通义千问兼容（P1 骨架，未启用）' },
  { value: 'claude', label: 'Claude（P1 骨架，未启用）' },
]

const VISION_CAPABLE: Record<AiProvider, boolean> = {
  deepseek: false,
  zhipu: true,
  openai: true,
  tongyi: true,
  claude: true,
}

const MODEL_OPTIONS: Record<AiProvider, string[]> = {
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  zhipu: ['glm-4.6v'],
  openai: ['gpt-4o-mini', 'gpt-4o'],
  tongyi: ['qwen-plus', 'qwen-max'],
  claude: ['claude-3-5-sonnet-latest', 'claude-3-opus-latest'],
}

const DEFAULT_BASE_URL: Record<AiProvider, string> = {
  deepseek: 'https://api.deepseek.com',
  zhipu: 'http://127.0.0.1:8100',
  openai: 'https://api.openai.com/v1',
  tongyi: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  claude: 'https://api.anthropic.com/v1',
}

const sourceLabel = computed(() => (info.value?.source === 'database' ? '后台配置' : '环境变量'))
const currentModels = computed(() => MODEL_OPTIONS[form.provider])
const supportsVision = computed(() => VISION_CAPABLE[form.provider])

async function load() {
  loading.value = true
  try {
    info.value = await fetchAiConfig(form.provider)
    form.provider = (info.value.provider as AiProvider) || 'deepseek'
    form.model = info.value.model
    form.baseURL = info.value.baseURL || DEFAULT_BASE_URL[form.provider]
    form.apiKey = ''
    clearKey.value = false
    testResult.value = null
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!auth.canManage) return
  saving.value = true
  try {
    const payload: {
      provider: AiProvider
      model: string
      baseURL: string
      apiKey?: string
    } = {
      provider: form.provider,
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
    ElMessage.success(`${form.provider} 配置已保存，不影响另一个 provider`)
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
    testResult.value = await testAiConnection(form.provider)
    ElMessage.success('连接测试成功')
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
        <p>每个 provider 独立保存，切换不会覆盖另一套配置；API Key 加密存储，页面只展示掩码。</p>
      </div>
      <div class="ai-config__badges">
        <el-tag :type="info?.apiKeyConfigured ? 'success' : 'warning'" effect="light">
          {{ info?.apiKeyConfigured ? '密钥已配置' : '密钥未配置' }}
        </el-tag>
        <el-tag type="info" effect="plain">来源：{{ sourceLabel }}</el-tag>
        <el-tag :type="supportsVision ? 'success' : 'warning'" effect="plain">
          视觉输入：{{ supportsVision ? '支持' : '不支持' }}
        </el-tag>
      </div>
    </div>

    <el-alert
      class="ai-config__notice"
      type="info"
      :closable="false"
      show-icon
      title="A4 宣传册使用文本模型读取化妆师资料并输出 HTML；作品图只引用真实上传照片。"
    />
    <el-alert
      v-if="!supportsVision"
      class="ai-config__notice"
      type="warning"
      :closable="false"
      show-icon
      title="当前 provider 不支持参考图"
      description="使用 DeepSeek 等纯文本模型时，A4 模板请留空参考图；否则生成会被阻断。"
    />

    <el-form label-width="120px" class="ai-config__form">
      <el-form-item label="Provider">
        <el-select
          v-model="form.provider"
          :disabled="!auth.canManage"
          style="width: 100%"
          @change="load"
        >
          <el-option
            v-for="item in PROVIDER_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </el-form-item>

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
          <el-option v-for="model in currentModels" :key="model" :label="model" :value="model" />
        </el-select>
        <div class="ai-config__hint">当前 provider 常用模型：{{ currentModels.join('、') }}</div>
      </el-form-item>

      <el-form-item label="Base URL">
        <el-input v-model="form.baseURL" :disabled="!auth.canManage" :placeholder="DEFAULT_BASE_URL[form.provider]" />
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
              : `请输入 ${form.provider} API Key / 调用凭据`
          "
          @input="clearKey = false"
        />
        <div class="ai-config__hint">
          当前掩码：{{ info?.apiKeyMask || '—' }}
          <span v-if="clearKey" class="ai-config__danger">保存后将清空已配置密钥</span>
        </div>
      </el-form-item>
    </el-form>

    <el-alert
      v-if="['openai', 'tongyi', 'claude'].includes(form.provider)"
      class="ai-config__notice"
      type="warning"
      :closable="false"
      show-icon
      title="P1 骨架仅保存配置与校验请求体，不会发起真实模型调用"
    />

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
