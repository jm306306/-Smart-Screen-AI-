#!/usr/bin/env bash
# 屏智 LIMS 公网演示：一键拉起 + 看门狗
#   node 后端(3000, 独立库 app.db) → caddy 静态站(8088, /api 反代) → pinggy SSH 隧道(公网 https)
# 用法：bash start.sh            # 启动并常驻看门狗（必须 setsid nohup 运行）
#      bash start.sh status     # 查看状态与公网地址
#      bash start.sh stop       # 全部停止
# 可调环境变量：REPO（仓库目录，默认脚本目录 ../../ai-screen-platform）、PORT（默认 8088）
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="${REPO:-$(cd "$DIR/../../ai-screen-platform" 2>/dev/null && pwd || echo "$DIR/ai-screen-platform")}"
PORT="${PORT:-8088}"
CADDY="${CADDY:-caddy}"

log() { echo "[$(date '+%F %T')] $*" >> "$DIR/supervisor.log"; }

start_node() {
  SSAI_DB_PATH="$DIR/app.db" LIMS_WEB_DIST="$REPO/apps/web/dist" \
    nohup node "$REPO/apps/server/dist/main.js" >> "$DIR/server.log" 2>&1 &
}
start_caddy() {
  LIMS_WEB_DIST="$REPO/apps/web/dist" \
    nohup $CADDY run --config "$DIR/Caddyfile" --adapter caddyfile >> "$DIR/caddy.out" 2>&1 &
}
start_tunnel() {
  # pinggy 免费隧道：地址 60 分钟有效，到期 ssh 自动退出，由看门狗重新拉起（地址会变）
  nohup ssh -p 443 -o StrictHostKeyChecking=no -o ServerAliveInterval=30 \
    -R0:localhost:$PORT a.pinggy.io >> "$DIR/tunnel.log" 2>&1 &
}

alive_node()   { pgrep -f "node .*apps/server/dist/main.js" >/dev/null; }
alive_caddy()  { pgrep -f "caddy run --config $DIR/Caddyfile" >/dev/null; }
alive_tunnel() { pgrep -f "ssh .*-R0:localhost:$PORT a.pinggy.io" >/dev/null; }

# 按进程名精确 kill，避免 pkill -f 的模式匹配到当前命令行把自己杀掉
kill_caddy() { for p in $(pgrep -x caddy); do grep -q "$DIR/Caddyfile" "/proc/$p/cmdline" 2>/dev/null && kill "$p"; done; }

cmd="${1:-start}"
case "$cmd" in
  status)
    echo "node:   $(alive_node && echo UP || echo DOWN)"
    echo "caddy:  $(alive_caddy && echo UP || echo DOWN)"
    echo "tunnel: $(alive_tunnel && echo UP || echo DOWN)"
    echo "public: $(grep -oE 'https://[a-z0-9.-]*\.free\.pinggy\.net' "$DIR/tunnel.log" 2>/dev/null | tail -1)"
    ;;
  stop)
    [ -f "$DIR/supervisor.pid" ] && kill "$(cat "$DIR/supervisor.pid")" 2>/dev/null && rm -f "$DIR/supervisor.pid"
    alive_node && pkill -f "node .*apps/server/dist/main.js"
    alive_caddy && kill_caddy
    alive_tunnel && pkill -f "ssh .*-R0:localhost:$PORT a.pinggy.io"
    echo stopped
    ;;
  start)
    echo $$ > "$DIR/supervisor.pid"
    : > "$DIR/tunnel.log"
    log "supervisor started"
    while true; do
      alive_node   || { log "start node";   start_node; }
      alive_caddy  || { log "start caddy";  start_caddy; }
      alive_tunnel || { log "start tunnel"; start_tunnel; }
      sleep 20
    done
    ;;
esac
