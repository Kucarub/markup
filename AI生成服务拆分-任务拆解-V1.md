---
doc_type: 任务拆解
source_decisions: 2026-11-30 架构讨论结论
title: AI 生成服务拆分 任务拆解 V1
version: V1
date: 2026-11-30
granularity: 功能级任务
task_count: 25
total_person_days: 18.75
schedule: W1-W4
team: 单人开发 + AI 编码助手
tech_stack: Node 20 + TypeScript + Express + Prisma + MySQL 8 + Redis + BullMQ + Vue 3；Python 3.11 + FastAPI + uvicorn + Pydantic + httpx；GLM-4.6V + GLM-Image
status: 待执行
---

# AI 生成服务拆分 任务拆解 V1

## 0. 文档说明

本文是 2026-11-30 架构讨论结论的可执行拆解，覆盖两个 AI 场景：

| 场景 | 输入 | 输出 |
|---|---|---|
| S1 宣传册 PDF | 用户个人参考信息 + 图片；系统提示词模板 + 系统参考图 | 排版后的 PDF |
| S2 TPO 推理 | TPO（时间/地点/场合）+ 图片 | 中文推理信息 + 生成图片 |

**已定架构决策**：

| 决策 | 结论 |
|---|---|
| 服务边界 | Node `ai-service` 管鉴权/任务/模板/产物；Python `ai-model-service` 只做模型侧能力 |
| Python 服务定位 | 通用能力服务，给别的团队复用；不绑定本项目业务语义与数据库 |
| 模型选型 | GLM-4.6V 做视觉推理，GLM-Image 出图；Midjourney V8 仅用于运营手工产出模板素材 |
| 调用契约 | Python 对外 OpenAI 兼容：`/v1/models`、`/v1/chat/completions`、`/v1/images/generations` |
| 租户鉴权 | `X-API-Key` + key hash + scopes + 配额；Node 服务是一个租户 `tenant=wechat-markup` |
| 产物链路 | Python 返回临时 URL → Node 拉取 → 写 `fileObject` → 对外签名 URL |
| 任务模型 | Node 侧持久化任务 + BullMQ 调度；PDF 渲染独立 worker |
| 数据 | 共享现有 MySQL；AI 服务只写自己的表，避免跨服务事务 |

**约定**：

- 任务 ID：`AI-{EPIC字母}-{两位序号}`，如 `AI-A-01`。
- 端：`P` Python 模型服务 / `N` Node AI 编排服务 / `O` 运营后台 / `G` 全局。
- 优先级：`P0` 本期必做；`P1` 可后置。
- 人日：1 人日 = 8 小时连续可交付时间，含自测；AI 协作下 CRUD/脚手架按 30%–50% 计，合规/真机/联调按 80%–100% 计。
- 验收标准必须可观测、可判定，不写「体验良好」这类主观描述。
- **全程不创建测试用户**：验证使用现有账号；如需新增用户，必须先告知用户本人。

**变更记录**

| 版本 | 日期 | 变更 |
|---|---|---|
| V1 | 2026-11-30 | 首版：基于「Node 业务编排 + Python 通用模型能力」拆分结论，30 条 / 22.25 人日 |
| V1.1 | 2026-11-30 | 按用户决策删除 EPIC D 小程序接入，改为 API 层验收；25 条 / 18.75 人日 |

## 1. 前提与复用

### 1.1 已有能力（不要重复实现）

| 已有能力 | 位置 | 本轮处理 |
|---|---|---|
| 模型调用与配置缓存 | `server/src/services/ai.ts` | 抽象为 provider 接口；DeepSeek 保留，Z.AI 通过 Python 服务接入 |
| AI 调用入口 | `server/src/routes/ai.ts`：`POST /api/ai/chat` | 保留；新增任务式接口，不动现有场景 |
| 配置表 | `ai_config` | 从单行改为按 provider 多行（`deepseek` / `zhipu`） |
| 用量日志 | `ai_usage_log` | 扩展 `scene/model/templateVersion/taskId` |
| 后台 AI 配置页 | `admin/src/views/ai/AiConfigView.vue` | 改成 provider 切换 |
| 后台菜单管理 | `admin/src/views/menus/MenusView.vue` | 新页面从这里挂菜单，不改导航机制 |
| 文件存储 | `fileObject` + 私有桶 + 签名路径 | 扩展 scene 白名单：`ai_reference` / `ai_input` / `ai_output` / `ai_pdf` |
| Redis | `server/package.json` 已有 `ioredis` | 新增 BullMQ 依赖做任务队列 |

### 1.2 外部依赖

| 项 | 决策 |
|---|---|
| Z.AI 接口 | `https://api.z.ai/api/paas/v4`；/`v4/images/generations` 用 `glm-image` |
| 模型 ID | `glm-4.6v`、`glm-image` 为工作假设；实施时以控制台实际 ID 为准，写在配置里不硬编码 |
| GLM-Image 约束 | 512–2048、32 的倍数；按次计费；无 Batch 折扣；参考图走 `image_url` / 扩展字段 |
| Midjourney | 无官方 API，不进自动化链路；仅运营手工产出参考图 |
| 合规 | 微信小程序「深度合成 - AI 绘画」类目、企业主体、算法备案或智谱备案号 + 盖章协议、AI 生成标识、日志留存 ≥ 6 个月 |

## 2. EPIC 总览

| EPIC | 名称 | 端 | 任务数 | 人日 | 周次 |
|---|---|---|---|---|---|
| A | Python 通用模型服务 | P | 7 | 5 | W1 |
| B | Node AI 编排服务 | N | 9 | 6.75 | W1–W3 |
| C | 运营后台配置与模板管理 | O | 4 | 3 | W3 |
| E | 部署、合规与验收 | G | 5 | 4 | W4 |
| **合计** | | | **25** | **18.75** | **W1–W4** |

## 3. 任务明细

### EPIC A Python 通用模型服务（W1，7 条 / 5 人日）

> 目标：对外提供稳定、OpenAI 兼容、可多租户复用的模型能力接口；不依赖本项目 MySQL 与对象存储。

| 任务ID | 任务名称 | 端 | 优先级 | 依赖 | 人日 | 验收标准 |
|---|---|---|---|---|---|---|
| AI-A-01 | 工程初始化：FastAPI + uvicorn + Pydantic + httpx + Dockerfile；`GET /healthz`、`GET /v1/models` | P | P0 | - | 0.5 | 容器可启动；`curl /healthz` 返回 `{"status":"ok"}`；`GET /v1/models` 返回 `glm-4.6v` 与 `glm-image` 的 id/owned_by |
| AI-A-02 | API Key 租户鉴权：`X-API-Key`，存储 key hash，字段 `tenant/scopes/allowed_models/rpm/daily_quota/enabled` | P | P0 | AI-A-01 | 1 | 无 Key 返回 401；错误 Key 返回 401；`scopes` 不含 `image` 调出图接口返回 403；Key 不明文出现在日志 |
| AI-A-03 | 限流与计量中间件：按 key 滑动窗口，记录 tenant/model/tokens/latency/status | P | P0 | AI-A-02 | 0.5 | 超过 rpm 返回 429 + `Retry-After`；每次调用有一条结构化日志，含 `tenant/model/latency_ms/status` |
| AI-A-04 | Provider 抽象 + Z.AI 实现：baseURL/model 从环境变量读取，超时、重试、错误码映射 | P | P0 | AI-A-01 | 1 | `provider.BaseProvider` 有 `chat()`/`image()`；Z.AI 凭证缺失时启动报清晰错误；上游 401/429/5xx 映射为稳定业务码 |
| AI-A-05 | `POST /v1/chat/completions`：OpenAI 兼容 messages，支持 `image_url` 视觉输入 | P | P0 | AI-A-02, AI-A-04 | 0.75 | 用 OpenAI Python SDK 可直接调用；传 1 张图 + 文本能返回中文描述；返回体含 `usage` |
| AI-A-06 | `POST /v1/images/generations`：扩展 `reference_images`、`size`、`n`、`response_format=url\|b64_json`，临时 URL 带 TTL | P | P0 | AI-A-02, AI-A-04 | 1 | 生成 n=2 时返回 2 条结果；`response_format=url` 返回可下载临时地址且带过期时间；非法 size 返回 400 |
| AI-A-07 | Python 服务自测与 OpenAPI 导出：curl + SDK 双通道、错误码、限流、模型 ID 核实 | P | P0 | AI-A-05, AI-A-06 | 0.5 | 3 条 curl 冒烟全通过；`/openapi.json` 可访问；记录实际可用模型 ID 到本文 §7 |

### EPIC B Node AI 编排服务（W1–W3，9 条 / 6.75 人日）

> 目标：业务侧唯一编排者；负责鉴权、模板、任务、产物落库；Python 服务只是能力供应商。

| 任务ID | 任务名称 | 端 | 优先级 | 依赖 | 人日 | 验收标准 |
|---|---|---|---|---|---|---|
| AI-B-01 | 独立 `ai-service` 骨架：Express + TS + 统一响应 + 内部 token 鉴权 + 健康检查 | N | P0 | - | 0.5 | `npm run build` 通过；无内部 token 访问 401；`/healthz` 返回 ok |
| AI-B-02 | `ai_config` 改 provider 多行：迁移 + 加密写入 + mask 回显 + 老代码兼容 | N | P0 | AI-B-01 | 0.75 | 迁移后表里 `deepseek` 与 `zhipu` 两行；API Key 密文不含明文；后台配置页可切换 provider |
| AI-B-03 | 新增 `ai_template` / `ai_generation_task` 迁移；Prisma Client 生成（沿用临时 output 复制方案） | N | P0 | AI-B-02 | 0.75 | `prisma migrate status` 无待应用迁移；`index.d.ts` 含 `aiTemplate`/`aiGenerationTask`；引擎文件未被覆盖 |
| AI-B-04 | `modelClient.ts`：调用 Python 服务，API Key 注入、超时 120s、重试 2 次、错误映射 | N | P0 | AI-A-05, AI-A-06, AI-B-01 | 0.75 | `tenant=wechat-markup`；Python 返回 429 时 Node 退避重试；上游不可达时任务置 failed 并记录 error |
| AI-B-05 | 模板解析：按 `scene` 取 `enabled + version`，生成输入快照（脱敏，不存原图） | N | P0 | AI-B-03 | 0.5 | 同一 scene 多版本只取启用版本；任务记录里能看到 `templateVersion`；快照不含手机号等敏感字段 |
| AI-B-06 | 任务接口：`POST /api/ai/generate`、`GET /api/ai/tasks/:id`、`GET /api/ai/tasks` | N | P0 | AI-B-03, AI-B-05 | 1 | 创建返回 `taskId`；相同 `idempotencyKey` 重复提交返回同一任务；列表按创建时间倒序分页 |
| AI-B-07 | BullMQ worker 编排：vision → image → 产物落库；并发/重试/死信队列 | N | P0 | AI-B-04, AI-B-06 | 1 | 任务状态依次出现 `queued/running/succeeded`；单步失败重试 2 次后进入 `failed`；死信可在后台看到 |
| AI-B-08 | PDF worker：HTML/CSS 模板 + Puppeteer 中文字体渲染，产物写 `fileObject`，返回签名 URL | N | P0 | AI-B-07 | 1 | 生成 PDF 可打开且中文不乱码；`fileObject.scene='ai_pdf'`；签名 URL 可下载；worker 并发限制 1–2 |
| AI-B-09 | 用量与日志扩展：`ai_usage_log` 增 `scene/model/templateVersion/taskId`；traceId 贯通 | N | P0 | AI-B-06 | 0.5 | 一次完整任务有 1 条 vision + N 条 image 用量记录；日志可用 taskId 串起 Node 与 Python |

### EPIC C 运营后台配置与模板管理（W3，4 条 / 3 人日）

| 任务ID | 任务名称 | 端 | 优先级 | 依赖 | 人日 | 验收标准 |
|---|---|---|---|---|---|---|
| AI-C-01 | AI 配置页改 provider 切换：`deepseek` / `zhipu`，mask 展示，测试连接 | O | P0 | AI-B-02 | 0.75 | 切换 provider 不覆盖另一套配置；API Key 只显示 mask；测试连接按钮返回模型与延迟 |
| AI-C-02 | 模板管理页：列表、新建、编辑、启用/停用、版本号与场景筛选 | O | P0 | AI-B-03 | 1 | 新建模板后菜单可见；停用后该 scene 不再取到；编辑产生新版本号 |
| AI-C-03 | 参考图上传与选择：复用 `fileObject`，scene=`ai_reference`，模板可多选参考图 | O | P0 | AI-C-02 | 0.75 | 上传后可在模板中勾选；参考图签名 URL 可预览；删除引用不影响文件本体 |
| AI-C-04 | 生成任务记录页：状态、步骤、耗时、token、产物预览、失败原因 | O | P1 | AI-B-09 | 0.5 | 可按用户/场景/状态筛选；失败任务显示 Python 返回的 error；产物可预览 |

### EPIC E 部署、合规与验收（W4，5 条 / 4 人日）

| 任务ID | 任务名称 | 端 | 优先级 | 依赖 | 人日 | 验收标准 |
|---|---|---|---|---|---|---|
| AI-E-01 | Docker Compose 增加 `ai-service` / `ai-model-service` / `pdf-worker` / Redis | G | P0 | AI-B-08, AI-A-01 | 0.75 | `docker compose up` 后 4 个服务健康；Node 能通过服务名访问 Python；MySQL 复用现有实例 |
| AI-E-02 | API Key 分配与环境隔离：dev/prod、Node key、团队 key 模板 | G | P0 | AI-A-02 | 0.5 | 两套环境 key 不通用；团队 key 模板文档就位；key 不进 Git |
| AI-E-03 | 微信小程序合规材料：类目、算法备案/智谱协议、AI 生成标识、日志留存 | G | P0 | - | 1 | 类目申请提交；备案号或盖章协议归档；生成结果带「AI 生成」标识；日志留存策略 ≥ 6 个月 |
| AI-E-04 | 端到端冒烟：S1、S2 各 1 条 API 链路，含失败重试与幂等 | G | P0 | AI-B-08, AI-E-01 | 1 | S1 产出可下载 PDF；S2 产出中文推理 + 2 张图；重复提交不重复计费；失败重试成功 |
| AI-E-05 | 成本与限流压测：并发 5 / 10，核对单任务成本 | G | P1 | AI-E-04 | 0.75 | 并发 10 时主 API p95 无明显劣化；记录单次 S1 成本 ≤ ¥0.6、S2 成本 ≤ ¥0.5 的实测值 |

## 4. 数据模型

### 4.1 `ai_config` 改为 provider 多行

```text
id, provider(unique), api_key_cipher, api_key_mask, base_url, model, updated_by, updated_at
```

保留 `encryptSensitive` / `decryptSensitive`，只回显 mask。

### 4.2 `ai_template`

```text
id, code, scene(brochure_pdf | tpo_reasoning), name, version,
prompt(text), reference_file_ids(json), enabled(bool),
created_at, updated_at
```

`code + version` 唯一；启用版本由 `scene + enabled` 决定。

### 4.3 `ai_generation_task`

```text
id, user_id, scene, template_version, idempotency_key,
input_snapshot(json), status(queued|running|succeeded|failed),
step(vision|image|pdf|done), result_file_ids(json),
tokens, latency_ms, error, created_at, updated_at
```

`user_id + idempotency_key` 唯一；结果只存 `fileObject` ID，不存 URL。

### 4.4 `ai_usage_log` 扩展

新增 `task_id`、`template_version`，`scene` 枚举增加 `brochure_pdf`、`tpo_reasoning`。

## 5. 接口清单

### 5.1 Python 模型服务（对外，多租户）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/healthz` | 健康检查 |
| GET | `/v1/models` | 能力发现 |
| POST | `/v1/chat/completions` | 视觉推理，OpenAI 兼容 |
| POST | `/v1/images/generations` | 出图，扩展 `reference_images` / `response_format` |

错误码：`40001` 参数错误、`40100` Key 无效、`40300` scope 不足、`42900` 限流、`50000` 上游异常。

### 5.2 Node AI 编排服务（业务侧）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/ai/generate` | 创建生成任务，入参含 `scene`、`input`、`idempotencyKey` |
| GET | `/api/ai/tasks/:id` | 查询单个任务状态与结果 |
| GET | `/api/ai/tasks` | 当前用户任务列表 |

### 5.3 后台接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET/PUT | `/api/admin/ai/config?provider=deepseek\|zhipu` | provider 配置 |
| POST | `/api/admin/ai/test` | 测试连接 |
| GET/POST | `/api/admin/ai/templates` | 模板列表/新建 |
| PUT | `/api/admin/ai/templates/:id` | 编辑/启停 |
| GET | `/api/admin/ai/tasks` | 任务记录 |

## 6. 目录结构

```text
ai-model-service/                  # Python
  app/
    main.py                        # FastAPI 入口
    auth.py                        # API Key 租户鉴权
    models.py                      # Pydantic 模型
    providers/base.py
    providers/zhipu.py
    routes/chat.py
    routes/images.py
    middleware/ratelimit.py
    middleware/metering.py
  config.yaml
  Dockerfile

server/src/                        # Node 扩展
  aiServiceIndex.ts                # 独立 ai-service 入口
  ai-service/app.ts                # 独立 Express app
  middlewares/internalToken.ts     # 服务间 token 鉴权
  services/ai/modelClient.ts
  services/ai/templates.ts
  routes/aiGenerate.ts
  workers/generation.ts
  scripts/renderPdf.ts

admin/src/views/ai/                # 后台扩展
  AiConfigView.vue                 # 改 provider 切换
  AiTemplatesView.vue              # 新增
  AiTasksView.vue                  # 新增
```

## 7. 模型 ID 与配置（文档核实，尚未计费调用）

| 用途 | provider | 模型 ID | 核实结论 |
|---|---|---|---|
| 视觉推理 | zhipu | `glm-4.6v` | Z.AI 官方 GLM-4.6V 文档示例使用此 ID；`POST /api/paas/v4/chat/completions`，支持 `image_url` 内容项 |
| 图像生成 | zhipu | `glm-image` | Z.AI 官方 GLM-Image API 参考使用此 ID；`POST /api/paas/v4/images/generations` |
| 文本对话 | deepseek | `deepseek-chat` | 沿用现有配置，不经过 Python 服务 |

核实记录（2026-11-30）：

- 官方文档：`https://docs.z.ai/guides/vlm/glm-4.6v`、`https://docs.z.ai/api-reference/image/generate-image`。
- `glm-image` 官方文档声明每次只返回 1 张临时图片 URL；服务层 `n>1` 通过多次上游调用实现，会产生多次计费。
- 官方图像 API 未文档化 `n`、`response_format`、`reference_images`；服务层保留这些扩展契约，其中 `reference_images` 暂按 `image_url`（单张）/ `images`（多张）向下游透传，联调时需按控制台实际支持情况确认。
- 尺寸配置按任务文档与 GLM-Image 指南保留 512–2048、32 的倍数；官方 API 参考对 `glm-image` 写了 1024–2048，生产前需在控制台确认下限。

配置项：`ZHIPU_BASE_URL`、`ZHIPU_API_KEY`、`AI_MODEL_IMAGE`、`AI_MODEL_VISION`、`RESULT_URL_TTL_SECONDS`、`PUBLIC_BASE_URL`、`RESULT_TOKEN_SECRET`、`API_KEYS_FILE`。

## 8. 风险与决策记录

| 风险 | 应对 |
|---|---|
| Midjourney 无 API、ToS 禁止自动化 | 只用于运营手工产出模板参考图，不进链路 |
| GLM-Image 人脸一致性弱 | 本期不承诺「同一张脸多套妆造」；若成为刚需，另立 LoRA / InstantID 专项 |
| 模板改动导致历史不可复现 | `templateVersion` 写入任务，永久保留 |
| 大图 base64 阻塞链路 | 默认 `response_format=url` + TTL，Node 拉取后落库 |
| Python 服务被多团队共用导致限流互相影响 | 按 key 独立 rpm / daily_quota；Node 用独立高配额 key |
| 合规阻塞上线 | AI-E-03 为 P0，未完成不得灰度 |
| Prisma generate EPERM | 沿用临时 output 目录生成 + 复制客户端文件、保留现有引擎的 workaround |

## 9. 验收汇总

| 层级 | 命令 / 方式 | 通过标准 |
|---|---|---|
| Python 服务 | `uvicorn app.main:app` + curl 三接口 | 200 + 正确数据结构 |
| Node 服务 | `npm run build` | 0 error |
| 数据库 | `prisma migrate status` | up to date |
| 后台 | `npm run build` | 0 error；模板页可操作 |
| 端到端 | AI-E-04 API 层冒烟 | S1 出 PDF、S2 出推理+图片，幂等与重试通过 |
| 合规 | AI-E-03 材料清单 | 类目/备案/标识/日志全部就位 |

## 10. 排期

| 周次 | 内容 | 人日 |
|---|---|---|
| W1 | EPIC A 全部 + EPIC B 骨架/配置/表 | 5 + 2 |
| W2 | EPIC B 剩余（modelClient、接口、worker、PDF） | 4.75 |
| W3 | EPIC C 后台管理 | 3 |
| W4 | EPIC E 部署合规与验收 | 4 |
| **合计** | | **18.75** |

> 任何新增需求须等量削减 P1 任务（当前 P1：AI-E-05，0.75 人日），或顺延排期。
