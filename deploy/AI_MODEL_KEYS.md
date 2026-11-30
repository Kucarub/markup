# AI 模型服务 API Key 管理

Python `ai-model-service` 只接受 `X-API-Key`，服务端 YAML 仅保存 SHA-256 hash；明文 Key 只存在于调用方环境变量中。

## 生成 hash

```bash
python ai-model-service/scripts/gen_key.py --tenant wechat-markup-dev
```

脚本不会把明文写入文件，输出类似：

```yaml
keys:
  - tenant: wechat-markup-dev
    key_hash: sha256:<64 位十六进制>
    scopes: [vision, image]
    allowed_models: [glm-4.6v, glm-image]
    rpm: 60
    daily_quota: 1000
    enabled: true
```

## 部署位置

- Compose 部署：把上面的 YAML 项写入 `${DATA_DIR}/ai-model-service/api_keys.yaml`；compose 会只读挂载到容器 `/app/config/api_keys.yaml`。
- 本地直连：复制到 `ai-model-service/config/api_keys.yaml`。
- 明文 Key 写入 `deploy/.env` 的 `AI_MODEL_API_KEY`；Node 的 `api` / `ai-service` / `pdf-worker` 容器通过环境变量注入。

模板：

- `deploy/config/ai-model-service/api_keys.dev.example.yaml`
- `deploy/config/ai-model-service/api_keys.prod.example.yaml`

## 环境隔离

| 环境 | tenant 建议 | 配置项 | 约束 |
|---|---|---|---|
| dev | `wechat-markup-dev` / `team-vision-dev` | 低 rpm、低日配额 | 可与 dev Z.AI key 搭配 |
| prod | `wechat-markup-prod` / `another-team-prod` | 高 rpm、高日配额 | 不得复用 dev Key，也不得复用 dev 结果签名密钥 |

`AI_SERVICE_TOKEN` 与 `RESULT_TOKEN_SECRET` 也必须 dev/prod 分开设置。所有明文只放在 `.env`，已被 `.gitignore` 忽略。

## 轮换步骤

1. 用 `gen_key.py` 生成新 Key hash。
2. 在 `api_keys.yaml` 新增一项 `enabled: true`，保留旧项。
3. 更新 `deploy/.env` 的 `AI_MODEL_API_KEY` 并重启 Node 服务。
4. 观察计量日志确认新 Key 有调用、旧 Key 无调用。
5. 把旧项改为 `enabled: false`，不要直接删除，便于审计追溯。

## scopes

| scope | 允许接口 |
|---|---|
| `vision` | `/v1/chat/completions`、`/v1/models` |
| `image` | `/v1/images/generations`、`/v1/models` |

只给团队精确所需的 scope 与 `allowed_models`，不要用全量 Key 做只读测试。
