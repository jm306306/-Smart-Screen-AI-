#!/bin/bash
# Smart-Screen-AI 本地开发服务保活
# 每 20 秒检查 web(:5173) / server(:3000)，端口不通自动拉起
# 用法：nohup bash scripts/watchdog.sh >/dev/null 2>&1 &
export PATH=/Users/MAc/.nvm/versions/node/v22.17.0/bin:$PATH
ROOT="/Users/MAc/Doubao/chats/2026-09-02/new-chat-2/ai-screen-platform"
cd "$ROOT" || exit 1

while true; do
  if ! curl -sf -o /dev/null http://localhost:5173/; then
    (cd "$ROOT/apps/web" && nohup pnpm dev >/tmp/ssai-web.log 2>&1 &)
    echo "[$(date '+%H:%M:%S')] web restarted (was down)" >> /tmp/ssai-watchdog.log
  fi
  if ! curl -sf -o /dev/null http://localhost:3000/api/configs/pages; then
    (cd "$ROOT/apps/server" && nohup node dist/main.js >/tmp/ssai-server.log 2>&1 &)
    echo "[$(date '+%H:%M:%S')] server restarted (was down)" >> /tmp/ssai-watchdog.log
  fi
  sleep 20
done
