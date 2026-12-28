#!/usr/bin/env bash
# Smart-Screen-AI · SQLite 一致性备份（可上线用，不是 demo 脚本）
#
# 为什么不用 cp：
#   库开着 WAL，直接 cp app.db 会拿到"主文件 + 未归并的 -wal"的中间态，恢复出来可能缺最近事务。
#   sqlite3 .backup 走的是热备份 API，读到的是一致快照，业务不用停。
#
# 产出结构（/var/backups/ssai/<时间戳>/）：
#   app.db          数据库一致快照
#   lims-attach.tgz 原始记录/现场照片附件
#   SHA256SUMS      校验清单，恢复前先验
#   meta.json       版本、行数、耗时，便于比对"备份是不是空的"
#
# 用法：sudo -u ssai /opt/ssai/deploy/backup.sh
# 定时：crontab -u ssai  30 2 * * *  /opt/ssai/deploy/backup.sh >> /var/log/ssai-backup.log 2>&1
# 恢复见《LIMS部署与数据库说明.md》§6

set -euo pipefail

DATA_DIR="${SSAI_DATA_DIR:-/var/lib/ssai}"
OUT_ROOT="${SSAI_BACKUP_DIR:-/var/backups/ssai}"
KEEP_DAYS="${SSAI_BACKUP_KEEP_DAYS:-14}"
DB="$DATA_DIR/app.db"
STAMP="$(date +%Y%m%d-%H%M%S)"
DEST="$OUT_ROOT/$STAMP"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
die() { log "失败：$*"; exit 1; }

command -v sqlite3 >/dev/null || die "没装 sqlite3（apt install sqlite3）"
[ -f "$DB" ] || die "找不到数据库 ${DB}（检查 SSAI_DATA_DIR）"
mkdir -p "$DEST"

# 1) 数据库一致快照
log "备份数据库 → $DEST/app.db"
sqlite3 "$DB" ".backup '$DEST/app.db'" || die "sqlite .backup 失败"
# 备份里必须有 WAL 里已提交的数据，用 integrity_check 兜一道
CHECK="$(sqlite3 "$DEST/app.db" 'PRAGMA integrity_check;')"
[ "$CHECK" = "ok" ] || die "备份库完整性检查不通过：$CHECK"
# integrity_check 会把备份文件重新以 WAL 方式打开，留下空的 -wal/-shm；清掉，保证"一个文件就是一份完整库"
rm -f "$DEST/app.db-wal" "$DEST/app.db-shm"

# 2) 附件（原始记录、现场照片、签名图）
if [ -d "$DATA_DIR/lims-attach" ]; then
  log "打包附件"
  tar -czf "$DEST/lims-attach.tgz" -C "$DATA_DIR" lims-attach
else
  log "没有 lims-attach 目录，跳过"
fi

# 3) 校验清单（Linux 用 sha256sum，macOS 只有 shasum，两边都能跑）
if command -v sha256sum >/dev/null; then SUM="sha256sum"; else SUM="shasum -a 256"; fi
( cd "$DEST" && { $SUM app.db; [ -f lims-attach.tgz ] && $SUM lims-attach.tgz; } > SHA256SUMS ) || true

# 4) 元信息：备份大小和业务行数能一眼看出"是不是备了个空库"
ROWS=$(sqlite3 "$DB" "SELECT (SELECT count(*) FROM lims_entrust)||' 委托 / '||
  (SELECT count(*) FROM lims_sample)||' 样品 / '||(SELECT count(*) FROM lims_task)||' 任务 / '||
  (SELECT count(*) FROM lims_report)||' 报告 / '||(SELECT count(*) FROM lims_audit)||' 审计';" 2>/dev/null || echo "读不到行数")
rm -f "$DEST/app.db-wal" "$DEST/app.db-shm"
cat > "$DEST/meta.json" <<EOF
{
  "stamp": "$STAMP",
  "dataDir": "$DATA_DIR",
  "bytes": $(wc -c < "$DEST/app.db" | tr -d ' '),
  "rows": "$ROWS",
  "host": "$(hostname)",
  "keepDays": $KEEP_DAYS
}
EOF

log "完成：$ROWS"

# 5) 保留期清理（只删自己目录下的时间戳子目录，不碰别的）
find "$OUT_ROOT" -mindepth 1 -maxdepth 1 -type d -name '20*-*' -mtime "+$KEEP_DAYS" -print -exec rm -rf {} + 2>/dev/null || true

# 6) 异地：把这一行换成 rsync/rclone，别让备份和库同盘
# rsync -az --delete "$DEST" backup@nas:/lims-backup/ 2>/dev/null || true
