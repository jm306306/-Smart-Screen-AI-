#!/bin/bash
# 每日 02:30 备份 LIMS 数据库到 /opt/lims-backup，保留 14 天（系统 python 3.6 无 backup API，直接拷贝库文件 + WAL）
set -e
D=/opt/lims-backup; mkdir -p "$D"
B="$D/app-$(date +%F)"
for x in app.db app.db-wal app.db-shm; do
  [ -f "/opt/lims-data/$x" ] && cp "/opt/lims-data/$x" "$B${x#app}"
done
find "$D" -name "app-*" -mtime +14 -delete
echo "$(date +%F_%T) backup ok $(du -ch "$B"* | tail -1 | cut -f1)" >> "$D/backup.log"
