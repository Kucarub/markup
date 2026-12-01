import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3100),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL 不能为空'),
  REDIS_URL: z.string().min(1, 'REDIS_URL 不能为空'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET 至少 16 位'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  CORS_ORIGINS: z.string().default('*'),
  WX_APPID: z.string().optional(),
  WX_SECRET: z.string().optional(),
  WX_TEMPLATE_INVITATION: z.string().optional(),
  WX_TEMPLATE_RESULT: z.string().optional(),
  OSS_REGION: z.string().optional(),
  OSS_BUCKET: z.string().optional(),
  OSS_ACCESS_KEY_ID: z.string().optional(),
  OSS_ACCESS_KEY_SECRET: z.string().optional(),
  AES_KEY: z.string().optional(),
  /** 本地文件存储目录（相对 server/），E2-05 开发期私有桶 */
  STORAGE_DIR: z.string().default('storage'),
  /** 文件签名密钥，缺省复用 JWT_SECRET */
  STORAGE_SECRET: z.string().optional(),
  /** 单文件大小上限（MB） */
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(5),
  /** DeepSeek 大模型：密钥只放在服务端，不下发小程序 */
  DEEPSEEK_API_KEY: z.string().optional(),
  DEEPSEEK_BASE_URL: z.string().url().default('https://api.deepseek.com'),
  DEEPSEEK_MODEL: z.string().default('deepseek-chat'),
  DEEPSEEK_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  /** P1 文本模型骨架：仅保存配置与校验请求体，不发起真实调用 */
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),
  TONGYI_API_KEY: z.string().optional(),
  TONGYI_BASE_URL: z.string().url().default('https://dashscope.aliyuncs.com/compatible-mode/v1'),
  TONGYI_MODEL: z.string().default('qwen-plus'),
  CLAUDE_API_KEY: z.string().optional(),
  CLAUDE_BASE_URL: z.string().url().default('https://api.anthropic.com/v1'),
  CLAUDE_MODEL: z.string().default('claude-3-5-sonnet-latest'),
  CLAUDE_API_VERSION: z.string().default('2023-06-01'),
  /** AI 编排服务独立进程：内部调用需携带 X-Internal-Token */
  AI_SERVICE_PORT: z.coerce.number().int().positive().default(3200),
  AI_SERVICE_TOKEN: z.string().min(16).optional(),
  /** Python 通用模型服务：Node 侧只作为能力供应商调用 */
  AI_MODEL_BASE_URL: z.string().url().default('http://127.0.0.1:8100'),
  AI_MODEL_API_KEY: z.string().optional(),
  AI_MODEL_VISION: z.string().default('glm-4.6v'),
  AI_MODEL_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  AI_MODEL_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  AI_MODEL_RETRY_BACKOFF_MS: z.coerce.number().int().nonnegative().default(500),
  /** PDF worker 使用的本机 Chrome/Edge 可执行文件；留空则 PDF 步骤报错 */
  PUPPETEER_EXECUTABLE_PATH: z.string().optional(),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n')
  throw new Error(`环境变量校验失败，请复制 .env.example 为 .env 后重试:\n${details}`)
}

export const env = parsed.data

export const isProd = env.NODE_ENV === 'production'

export const corsOrigins = env.CORS_ORIGINS === '*' ? true : env.CORS_ORIGINS.split(',').map((s) => s.trim())
