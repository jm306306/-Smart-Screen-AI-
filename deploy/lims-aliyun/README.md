# 屏智 LIMS · 阿里云单机部署（Docker）

一台 2核2G 轻量服务器（Alibaba Cloud Linux / Ubuntu 均可），后端跑 Docker，前端静态包由 nginx 容器发布。

## 目录约定
- `/opt/lims`：代码（私有仓库，用 `git archive` 打包上传）
- `/opt/lims/apps/web/dist`：前端产物（在开发机 `pnpm --filter @ssai/web build` 后上传，2G 服务器直接跑 Vite 会 OOM）
- `/opt/lims-data`：数据库与附件（`SSAI_DB_PATH=/var/lib/ssai/app.db`，属主 uid 10001）
- `/opt/lims-backup`：每日 02:30 备份，保留 14 天
- `/opt/lims-deploy`：本目录文件 + `ssai.env`（含密钥，chmod 600）+ `accounts.txt`

## 步骤
```bash
# 1. 后端镜像（含 core-schema 构建）
cd /opt/lims && docker build -f deploy/Dockerfile -t ssai-server:1.0 .
# 2. 配置
cp ssai.env.example ssai.env && chmod 600 ssai.env   # 填 SSAI_AUTH_SECRET / *_TOKEN
mkdir -p /opt/lims-data && chown 10001:10001 /opt/lims-data
# 3. 启动
docker compose up -d
# 4. 备份
chmod +x backup.sh && (crontab -l; echo "30 2 * * * /opt/lims-deploy/backup.sh") | crontab -
```

## 踩坑
- nginx 1.27 的 `.js` MIME 是 `text/javascript`，`gzip_types` 要包含它，否则 1MB 主包不压缩。
- macOS `tar` 会带 `._*` 文件，上传后 `find dist -name "._*" -delete`。
- 根路径 `location = /` 返回带脚本的小页面跳到 `/index.html#/admin/lims/dashboard`，不能 302 到 `/#/...`。
