#!/usr/bin/env bash
# Smart-Screen-AI · 上线前自检（部署前一条命令过一遍，别到客户现场才发现）
#
# 检查项都对应真实踩过的坑：
#   node 版本（node:sqlite 要 22+） / dist 有没有构建 / 数据目录可写 / 磁盘余量 /
#   端口占用 / 密钥长度 / 备份目录可写 / nginx 配置语法 / sqlite 可用
#
# 用法：SSAI_DATA_DIR=... ./deploy/preflight.sh
# 退出码：0 全过；1 有 blocking 项（可选项失败只提示）

set -uo pipefail

DATA_DIR="${SSAI_DATA_DIR:-/var/lib/ssai}"
PORT="${PORT:-3000}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

PASS=0; WARN=0; FAIL=0
ok()   { printf '  ✅ %s\n' "$*"; PASS=$((PASS+1)); }
warn() { printf '  ⚠️  %s\n' "$*"; WARN=$((WARN+1)); }
bad()  { printf '  ❌ %s\n' "$*"; FAIL=$((FAIL+1)); }

echo "== 运行时 =="
if command -v node >/dev/null; then
  V="$(node -v)"; MAJOR="${V#v}"; MAJOR="${MAJOR%%.*}"
  if [ "$MAJOR" -ge 22 ]; then ok "node $V"; else bad "node $V 太旧，node:sqlite 需要 22+"; fi
else bad "没装 node"; fi
command -v sqlite3 >/dev/null && ok "sqlite3 $(sqlite3 --version | awk '{print $1}')" || bad "没装 sqlite3（备份/恢复要用）"

echo "== 构建产物 =="
if [ -f "$ROOT/apps/server/dist/main.js" ]; then
  ok "server dist 存在（$(date -r "$ROOT/apps/server/dist/main.js" '+%F %T' 2>/dev/null || echo '时间未知')）"
else bad "缺 apps/server/dist/main.js，先 cd apps/server && npx nest build"; fi
if [ -d "$ROOT/apps/web/dist" ]; then ok "web dist 存在"; else warn "没有 apps/web/dist，前端未构建（用 nginx 托管静态时必须有）"; fi

echo "== 数据目录 =="
mkdir -p "$DATA_DIR" 2>/dev/null || true
if [ -w "$DATA_DIR" ]; then ok "$DATA_DIR 可写"; else bad "$DATA_DIR 不可写"; fi
if [ -f "$DATA_DIR/app.db" ]; then
  C="$(sqlite3 "$DATA_DIR/app.db" 'PRAGMA integrity_check;' 2>/dev/null || echo err)"
  [ "$C" = "ok" ] && ok "现有库完整性 ok" || bad "现有库 integrity_check=$C"
else
  warn "还没有 app.db（首次启动会自动建）"
fi

echo "== 磁盘 =="
AVAIL="$(df -Pk "$DATA_DIR" | awk 'NR==2{print $4}')"
if [ "${AVAIL:-0}" -gt 2097152 ]; then ok "剩余 $((AVAIL/1024/1024))GB"; else warn "剩余不足 2GB（$((AVAIL/1024))MB），附件和备份会写满"; fi

echo "== 端口 =="
if command -v lsof >/dev/null; then
  if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then warn "端口 $PORT 已被占用（若是本服务在跑，属正常）"; else ok "端口 $PORT 空闲"; fi
else warn "没有 lsof，跳过端口检查"; fi

echo "== 密钥 =="
if [ -n "${SSAI_AUTH_SECRET:-}" ]; then
  if [ "${#SSAI_AUTH_SECRET}" -ge 32 ]; then ok "SSAI_AUTH_SECRET ${#SSAI_AUTH_SECRET} 位"; else bad "SSAI_AUTH_SECRET 仅 ${#SSAI_AUTH_SECRET} 位，至少 32"; fi
else warn "未设置 SSAI_AUTH_SECRET（会用数据目录 auth.secret，重建容器会丢会话）"; fi
if [ -n "${SSAI_SIGN_KEY:-}" ]; then
  if [ "${#SSAI_SIGN_KEY}" -ge 32 ]; then ok "SSAI_SIGN_KEY ${#SSAI_SIGN_KEY} 位（机构签章可用）"; else bad "SSAI_SIGN_KEY 仅 ${#SSAI_SIGN_KEY} 位，至少 32"; fi
else warn "未设置 SSAI_SIGN_KEY（报告只有手写签名图 + 指纹，无机构签章）"; fi
[ -n "${SSAI_TENANT_ID:-}" ] && ok "SSAI_TENANT_ID=$SSAI_TENANT_ID" || warn "未设置 SSAI_TENANT_ID（用演示默认租户）"

echo "== 备份目录 =="
BK="${SSAI_BACKUP_DIR:-$DATA_DIR/../backups}"
mkdir -p "$BK" 2>/dev/null || true
[ -w "$BK" ] && ok "$BK 可写" || bad "$BK 不可写"

echo "== 对象存储 =="
if [ -n "${SSAI_OBJECT_STORAGE_ENDPOINT:-}" ]; then
  if [ -n "${SSAI_OBJECT_STORAGE_KEY:-}" ] && [ -n "${SSAI_OBJECT_STORAGE_SECRET:-}" ]; then
    ok "S3 端点 ${SSAI_OBJECT_STORAGE_ENDPOINT}（密钥已配，服务启动后 /deployment 会真探测）"
  else warn "配了端点但没配 KEY/SECRET，实际仍走本地目录"; fi
else warn "未配对象存储，附件落本地目录（单机可用）"; fi

echo "== nginx =="
if command -v nginx >/dev/null; then
  if [ -f "$ROOT/deploy/nginx-ssai.conf" ]; then
    TMP="$(mktemp)"; cp "$ROOT/deploy/nginx-ssai.conf" "$TMP"
    # 单独 -t 会因缺 http 上下文报错，只做"能不能被解析"的粗检
    if nginx -t -c "$TMP" >/dev/null 2>&1; then ok "nginx 配置语法可解析"; else warn "nginx -c 单独校验不通过（缺 http 上下文属正常，需并入主配置后再 nginx -t）"; fi
    rm -f "$TMP"
  else warn "没有 nginx-ssai.conf"; fi
else warn "没装 nginx，跳过"; fi

echo
echo "结果：通过 $PASS 项 / 提示 $WARN 项 / 阻断 $FAIL 项"
[ "$FAIL" -eq 0 ] || exit 1
