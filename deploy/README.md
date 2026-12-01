# 部署手册（2 vCPU / 2 GiB / 40 GiB / 不限流量）

单机部署形态：**MySQL + Redis + API + pdf-worker + 宿主机 Nginx** 承载 A4 宣传册主链路；`ai-service` 与 Python `ai-model-service` 保留为旧版能力服务，非本期主链路。admin 静态文件由宿主机 Nginx 托管，图片走 OSS 直连。

```
公网 80/443 → 宿主机 Nginx ─┬─ /            → /var/www/wechat-admin（admin dist）
                            └─ /api/*, /api-docs → 127.0.0.1:3000（api 容器）
api 容器 ── db 容器（3306 仅 compose 内网）
api 容器 ── redis 容器（BullMQ 任务队列）
api 容器 ── DeepSeek（文本模型，输出一页 A4 HTML）
pdf-worker ── redis + 本地 Chromium（打印 A4 PDF）
ai-service / ai-model-service ── 旧版能力服务，非 A4 主链路（其他团队使用时才需启动）
ai-model-service ── Z.AI 上游（仅容器内网可访问）
```

A4 主链路**不生成、不修改、不风格化人脸**：作品图只来自化妆师真实上传照片；模型只输出版式与 CSS 裁切参数。

内存预算：系统 300M + dockerd 120M + MySQL 640M + Redis 96M + API 384M + ai-service 192M + ai-model-service 256M + pdf-worker 256M + Nginx 30M ≈ **2.27G**，2G 机器需启用 2G swap，并按实际并发下调各容器 mem_limit。
磁盘预算：系统 5G + 镜像 1.5G + MySQL 数据 3–6G + 日志 0.5G ≈ **12G / 36G 可用**。

---

## 一、服务器初始化（Ubuntu 24.04 LTS）

```bash
# 1. 基础软件
sudo apt update && sudo apt install -y nginx curl ca-certificates

# 2. 2G swap（防止偶发 OOM）
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee -a /etc/sysctl.conf && sudo sysctl -p

# 3. journald 限额（40G 系统盘不要被日志吃掉）
sudo sed -i 's/^#\?SystemMaxUse=.*/SystemMaxUse=200M/' /etc/systemd/journald.conf
sudo systemctl restart systemd-journald

# 4. Docker（用阿里云镜像源；装完把日志上限写进 daemon.json）
curl -fsSL https://get.docker.com | sudo sh -s -- --mirror Aliyun
sudo tee /etc/docker/daemon.json >/dev/null <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "2" }
}
EOF
sudo systemctl restart docker && sudo systemctl enable docker

# 5. 目录
sudo mkdir -p /opt/wechat /srv/wechat/mysql /srv/wechat/storage /var/www/wechat-admin
sudo chown -R $USER:$USER /opt/wechat /srv/wechat
```

安全组只放行 **22 / 80 / 443**。3306、3000、3200、8100 都不对外（compose 里这些端口均只绑 127.0.0.1 或仅内网可达）。

---

## 二、构建镜像（在本地做，服务器只 pull）

`server` 镜像同时供 `api` / `ai-service` / `pdf-worker` 三个容器使用；Python 能力服务单独构建。

```bash
docker build -t wechat-markup-api:1.0.1 ./server
docker build -t wechat-markup-ai-model:1.0.1 ./ai-model-service
docker save wechat-markup-api:1.0.1 wechat-markup-ai-model:1.0.1 -o ai-stack-1.0.1.tar
scp -i .\make-up.pem .\ai-stack-1.0.1.tar root@106.15.8.132:/tmp/
```

服务器加载并切换版本（首次部署需先按第三节准备好 `api_keys.yaml`）：

```bash
cd /opt/wechat/deploy
sudo docker load -i /tmp/ai-stack-1.0.1.tar
# .env: IMAGE=wechat-markup-api:1.0.1 / AI_MODEL_IMAGE=wechat-markup-ai-model:1.0.1
sudo docker compose --env-file .env config --quiet
sudo docker compose --env-file .env up -d db redis
sudo docker compose --env-file .env run --rm api npx prisma migrate deploy
sudo docker compose --env-file .env up -d ai-model-service api ai-service pdf-worker
curl http://127.0.0.1:3000/api/ping
curl http://127.0.0.1:3200/healthz
curl http://127.0.0.1:8100/healthz
```

Nginx 配置改动后用 `sudo systemctl reload nginx` 生效。



## 三、部署

```bash
# 1. 上传部署目录
scp -r deploy/ user@server:/opt/wechat/

# 2. 配置环境变量（替换所有 please-replace-*；DB_ROOT_PASSWORD 需与 DATABASE_URL 一致）
cd /opt/wechat/deploy
cp .env.example .env && chmod 600 .env
vi .env

# 3. 准备 Python API Key hash 文件（只在服务端保存 hash）
#    先在仓库根目录本地执行：python ai-model-service/scripts/gen_key.py --tenant wechat-markup-prod
#    把输出项的 key_hash 填到下面 YAML；明文只写入服务器 .env 的 AI_MODEL_API_KEY
mkdir -p ${DATA_DIR:-/srv/wechat}/ai-model-service
cp config/ai-model-service/api_keys.prod.example.yaml ${DATA_DIR:-/srv/wechat}/ai-model-service/api_keys.yaml
vi ${DATA_DIR:-/srv/wechat}/ai-model-service/api_keys.yaml

# 4. 校验 compose 并启动基础设施
docker compose --env-file .env config --quiet
docker compose --env-file .env up -d db redis
docker compose --env-file .env ps

# 5. 初始化/升级表结构（一次性容器执行）
docker compose --env-file .env run --rm api npx prisma migrate deploy

# 6. 启动全部业务服务
docker compose --env-file .env up -d ai-model-service api ai-service pdf-worker
docker compose --env-file .env ps

# 7. 健康检查
curl http://127.0.0.1:3000/api/ping
curl http://127.0.0.1:3200/healthz
curl http://127.0.0.1:8100/healthz
```

首次部署后的管理员账号按现有流程人工初始化；自动化脚本不创建用户或测试账号。Key 生成与轮换详见 `AI_MODEL_KEYS.md`。

---

## 四、admin 静态站点

```bash
# 本地构建（VITE_API_BASE 留空，与 API 同域）
cd admin && npm run build

# 上传
rsync -avz --delete dist/ user@server:/var/www/wechat-admin/
```

```bash
# 服务器：启用站点
sudo cp /opt/wechat/deploy/nginx.conf /etc/nginx/conf.d/wechat-markup.conf
sudo vi /etc/nginx/conf.d/wechat-markup.conf   # 把 your.domain 换成实际域名
sudo nginx -t && sudo systemctl reload nginx

# HTTPS（证书自动注入 443 与续期任务）
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your.domain
```

访问 `https://your.domain/` 即是后台登录页。

---

## 五、日常更新

```bash
cd /opt/wechat/deploy
sudo docker load -i /tmp/ai-stack-1.0.1.tar
sudo docker compose --env-file .env config --quiet
sudo docker compose --env-file .env run --rm api npx prisma migrate deploy   # 有新迁移时执行
sudo docker compose --env-file .env up -d api ai-service pdf-worker ai-model-service
sudo docker compose --env-file .env ps
```

仅数据库/Redis 镜像升级时用 `docker compose --env-file .env pull db redis`，再 `up -d db redis`。

回滚：把 `.env` 里的 `IMAGE`（以及变化时的 `AI_MODEL_IMAGE`）改回上一版本，再执行
`docker compose --env-file .env up -d api ai-service pdf-worker ai-model-service`。

admin 有改动时重新构建并 `rsync` 到 `/var/www/wechat-admin`。

---

## 六、备份（不占系统盘）

```bash
chmod +x /opt/wechat/deploy/scripts/backup.sh
# 安装 ossutil 并配置 AccessKey 后，加入 crontab：
# 0 3 * * * /opt/wechat/deploy/scripts/backup.sh >> /srv/wechat/backup.log 2>&1
```

脚本把 `mysqldump` 压缩后推到 OSS，本地保留最近 1 份。

---

## 七、资源维护

```bash
# 每周清一次旧镜像与悬空层（保留 7 天内的）
docker image prune -af --filter "until=168h"
docker builder prune -af

# 磁盘 / 内存观测
df -h /        && free -m && docker stats --no-stream

# AI 日志留存（建议每日 03:00 定时任务）
cd /opt/wechat/deploy
docker compose --env-file .env run --rm --no-deps api npm run logs:retention
```

`docker stats` 里 api 常驻约 230M、db 约 300M 属正常；pdf-worker 渲染 PDF 时峰值可到 256M；api 长期贴近 512M 上限说明有内存泄漏，需要排查。`.env` 与 `${DATA_DIR}/ai-model-service/api_keys.yaml` 不在备份脚本内，需单独离线保存。

---

## 八、小程序与域名

- `miniprogram/config/env.js` 的 `baseURL` 改为 `https://your.domain`
- 小程序后台「服务器域名」需加入 `https://your.domain`（request / uploadFile / downloadFile）
- 配置 OSS 后，图片地址是 `https://<bucket>.oss-cn-xxx.aliyuncs.com/...`，需把该域名加入 **downloadFile 合法域名**
- OSS Bucket 保持**私有**权限（默认），不要开公共读：读取全靠 15 分钟签名地址，上传经服务器转发
- admin 的 `VITE_API_BASE` 留空即可，同域请求
- `ai-service` 3200 与 `ai-model-service` 8100 只绑 `127.0.0.1`，不需要公网域名；两者属于旧版能力服务，A4 宣传册主链路不调用 Python 出图接口
- 展示 A4 产物时标注「AI 辅助排版」；PDF 页脚已内置该标识，不使用「AI 生成图片」标识

---

## 九、常见问题

| 现象 | 原因 / 处理 |
|---|---|
| api 容器反复重启 | 看 `docker compose logs api`；多为 `.env` 缺 `JWT_SECRET` / `DATABASE_URL` 格式错 |
| `ai-model-service` unhealthy | 看 `docker compose logs ai-model-service`；检查 `ZHIPU_API_KEY`、`REQUIRE_ZHIPU_KEY`、`RESULT_TOKEN_SECRET`，以及 `${DATA_DIR}/ai-model-service/api_keys.yaml` 是否是文件而非目录 |
| `ai-service` 返回 401 | `AI_SERVICE_TOKEN` 与调用方不一致；确认 `.env` 已重建容器 |
| Python 服务返回 `40100/40300/42900` | 分别为 Key 无效、scope/模型越权、rpm/日配额限流；429 按 `Retry-After` 退避，Key 调整见 `AI_MODEL_KEYS.md` |
| 生成任务失败且错误含 `Connection is closed` | Redis 不可用；检查 `redis` 容器健康与 `REDIS_URL=redis://redis:6379/0` |
| 生成任务失败且错误含 `Redis version needs to be greater or equal than 5.0.0` | BullMQ 要求 Redis ≥ 5；本地 3.2 会导致入队失败，改用 compose 的 `redis:7-alpine` 或升级本地 Redis |
| PDF 无中文或渲染失败 | 确认镜像安装了 `chromium` / `fonts-noto-cjk`，且 `PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium` |
| 上传 413 | 检查 Nginx `client_max_body_size`（默认 8m）与 `MAX_UPLOAD_MB` |
| 图片地址仍是 `/api/files/raw?...` | `OSS_BUCKET/REGION/ACCESS_KEY_ID/ACCESS_KEY_SECRET` 四个变量不全，未切到 OSS |
| 后台登录后立刻退出 | `JWT_SECRET` 每次重建容器都变过；固定写入 `.env` 即可 |
| 签名地址 http 而非 https | 确认 Nginx 传了 `X-Forwarded-Proto`，服务端已开启 `trust proxy` |
| 磁盘涨得快 | `docker image prune -af`；检查 MySQL binlog（已限制 3 天）与 `/srv/wechat` 备份残留 |

---

## 十、AI 验收与压测

健康检查只证明服务在线；任务链路验收在 `server/` 目录执行，使用现有账号 token，不创建用户：

```bash
cd /path/to/wechat_markup/server

# A4 主链路健康检查
curl http://127.0.0.1:3000/api/ping
curl http://127.0.0.1:3200/healthz

# 旧版 Python 能力服务（可选，非 A4 主链路）
curl http://127.0.0.1:8100/healthz
curl -H "X-API-Key: <AI_MODEL_API_KEY>" http://127.0.0.1:8100/v1/models

# 非付费压测：只打任务列表 GET；脚本默认 3100，这里显式指向 api 容器 3000
LOAD_BASE=http://127.0.0.1:3000 LOAD_TOKEN=<现有账号token> \
  LOAD_CONCURRENCY=5 LOAD_REQUESTS=20 npm run load:ai
LOAD_BASE=http://127.0.0.1:3000 LOAD_TOKEN=<现有账号token> \
  LOAD_CONCURRENCY=10 LOAD_REQUESTS=40 npm run load:ai

# A4 宣传册：真实 DeepSeek 文本调用 + 本地 Chromium 渲染，需先确认付费授权
VERIFY_BASE=http://127.0.0.1:3000 VERIFY_AI_TOKEN=<现有账号token> \
  VERIFY_AI_ARTIST_ID=1 npm run verify:ai-e2e
```

`verify:ai-e2e` 固定校验 `scene=brochure_a4`：重复 `idempotencyKey` 返回同一 taskId、任务成功、产物同时包含 `ai_pdf` 与 `ai_html`、没有 AI 图片产物，并写入含 token 的 `ai_usage_log`。当前本地非付费压测基线：并发 5/20 请求 p95 **31ms**，并发 10/40 请求 p95 **41ms**，均 0 失败；该结果不能替代真实 DeepSeek 调用与单任务成本实测。合规材料与展示标识见 `AI_COMPLIANCE.md`。

## 十一、P1 文本模型骨架配置（不发起真实调用）

后台「AI 模型配置」可保存下列 provider 的 `model / baseURL / key`，`chat()` 只构建请求体并返回明确的「未启用真实调用」错误，不发送任何请求：

| provider | 对应适配器 | 环境变量 | 默认 Base URL |
|---|---|---|---|
| `openai` | `openaiCompatible.ts` | `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` | `https://api.openai.com/v1` |
| `tongyi` | `openaiCompatible.ts` | `TONGYI_API_KEY` / `TONGYI_BASE_URL` / `TONGYI_MODEL` | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| `claude` | `claude.ts` | `CLAUDE_API_KEY` / `CLAUDE_BASE_URL` / `CLAUDE_MODEL` / `CLAUDE_API_VERSION` | `https://api.anthropic.com/v1` |

三者的 `supportsVision=true`，但本期 A4 主链路仍固定使用 `deepseek`；启用真实调用前需要补齐适配器实现与付费授权。
