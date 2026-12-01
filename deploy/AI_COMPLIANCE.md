# A4 宣传册 AI 辅助排版合规清单

> 状态分为：已实现（代码可验证）、待运营提交（需人工/外部流程）、待归档（需保存凭证）、不适用（本期 A4 主链路不触发）。

| 项目 | 状态 | 证据 / 操作 |
|---|---|---|
| 微信小程序「深度合成 - AI 绘画」类目 | 本期不适用 | A4 主链路只排版化妆师真实上传照片，不生成、补脸、换脸、美颜或风格化人脸；旧 Python 出图链路如仍由其他团队使用，需另行按原要求申请类目 |
| 企业主体资质 | 待运营提交 | 小程序主体需为企业，保存主体认证材料 |
| 算法备案 / 供应商协议 | 待归档 | A4 使用 DeepSeek 文本模型；按实际供应商要求归档备案号或盖章协议。旧 Z.AI 链路如仍保留，继续归档 `deploy/compliance/` |
| AI 辅助排版标识 | 已实现（PDF + 后台） | `server/src/scripts/renderPdf.ts` 在 PDF 页脚输出「AI 辅助排版」；后台任务页展示「AI 辅助排版」标签 |
| AI 生成图片标识 | 本期不适用 | A4 不产出 AI 图片；历史 `ai_output` 图片产物若仍展示，继续沿用原「AI 生成」标识 |
| 作品图来源 | 已实现 | `imageManifest.ts` 只取 `status=online` 且 `type=image` 的真实作品；`htmlSanitizer.ts` 强制每个 `<img src>` 命中 `image_manifest` |
| 用户输入脱敏 | 已实现 | `profileSnapshot.ts` / `templates.ts` 排除手机号、邮箱、身份证、openid、token 与地址，并脱敏输入快照 |
| Token 计量 | 已实现 | `ai_usage_log` 只记录文本模型 token；不记录图像张数，也不调用图像生成接口 |
| 日志留存 ≥ 6 个月 | 已实现（脚本） | `server/scripts/retention.cjs` 默认保留 180 天；`npm run logs:retention` 由定时任务执行 |
| Key 不进 Git | 已实现 | 明文只在 `.env`，hash 模板在 `deploy/config/ai-model-service/*.example.yaml` |

## 上线前检查

1. 完成小程序主体认证，保存截图。
2. 按实际使用的文本模型供应商归档备案号或协议；旧 Z.AI 链路仍在用时继续归档其材料。
3. 配置定时任务执行 `npm run logs:retention`，建议每日 03:00。
4. 确认 PDF 页脚与后台任务页显示「AI 辅助排版」，而不是「AI 生成图片」；确认最终 PDF 中作品图全部来自真实上传照片。
5. 确认 `deploy/.env` 中 `AI_SERVICE_TOKEN`、`RESULT_TOKEN_SECRET` 为生产随机值，且 dev/prod 不通用。
6. 真实 DeepSeek 调用前确认付费授权；验收后记录单页 token、渲染耗时与任务 ID。

## 实测记录（2026-12-01）

| 项 | 值 |
|---|---|
| 任务 | `taskId=8`，`scene=brochure_a4`，`status=succeeded`，`step=done` |
| 文本模型 | 配置 `deepseek-chat`，响应返回 `deepseek-flash`；`provider=deepseek` |
| Token | `promptTokens=787`，`completionTokens=821`，`totalTokens=1608` |
| 耗时 | `latencyMs=6413`（含真实模型调用、HTML 清洗与本地 Chromium 渲染） |
| 产物 | `fileId=8` `ai_pdf` 145,200 B；`fileId=9` `ai_html` 1,907 B |
| 图片来源 | HTML 中 1 张 `<img>`，1/1 命中真实作品图 `image_manifest` |
| 图像生成 | 0 次；`ai_usage_log` 仅 1 条文本 token 记录 |
| 幂等 | 同一 `idempotencyKey=a4-real-1796114801` 两次请求返回同一 `taskId=8` |
| 标识 | PDF 页脚与后台任务页均为「AI 辅助排版」，无「AI 生成图片」标识 |

费用按实际供应商单价 × 上述 token 计算；本记录不预估金额。本地 Redis 3.2.100 不满足 BullMQ ≥5.0 的入队要求，测试时由同一 A4 processor 在进程内完成真实调用，生产部署使用 compose 的 `redis:7-alpine`。
