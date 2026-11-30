# AI 生成能力合规清单

> 状态分为：已实现（代码可验证）、待运营提交（需人工/外部流程）、待归档（需保存凭证）。

| 项目 | 状态 | 证据 / 操作 |
|---|---|---|
| 微信小程序「深度合成 - AI 绘画」类目 | 待运营提交 | 在微信公众平台提交类目申请，保存受理截图与审批结果 |
| 企业主体资质 | 待运营提交 | 小程序主体需为企业，保存主体认证材料 |
| 算法备案 / 智谱备案号 + 盖章协议 | 待归档 | 使用 Z.AI 提供的备案号或盖章协议，归档到 `deploy/compliance/` |
| AI 生成标识 | 已实现（PDF + 后台） | `server/src/scripts/renderPdf.ts` 在 PDF 页脚输出「AI 生成内容」；后台任务列表返回 `aiGenerated: true` 并显示标识 |
| AI 生成标识（图片产物） | 待接入方展示 | 图片二进制不内嵌文字；调用方需按 `aiGenerated` 在展示层标注「AI 生成」 |
| 日志留存 ≥ 6 个月 | 已实现（脚本） | `server/scripts/retention.cjs` 默认保留 180 天；`npm run logs:retention` 由定时任务执行 |
| 用户输入脱敏 | 已实现 | `server/src/services/ai/templates.ts` 对手机号、邮箱、base64 图片等生成脱敏快照 |
| Key 不进 Git | 已实现 | 明文只在 `.env`，hash 模板在 `deploy/config/ai-model-service/*.example.yaml` |

## 上线前检查

1. 完成类目申请与主体认证，保存截图。
2. 归档算法备案号或智谱盖章协议。
3. 配置定时任务执行 `npm run logs:retention`，建议每日 03:00。
4. 确认所有展示生成图片/AML PDF 的页面显示「AI 生成」标识。
5. 确认 `deploy/.env` 中 `AI_SERVICE_TOKEN`、`RESULT_TOKEN_SECRET` 为生产随机值，且 dev/prod 不通用。
