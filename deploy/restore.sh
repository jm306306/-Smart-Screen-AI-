#!/usr/bin/env bash
# Smart-Screen-AI · 从备份恢复（演练过才敢写"能恢复"）
#
# 备份只证明"文件在"，恢复才证明"业务能回来"。这个脚本做的事：
#   1. 校验清单：SHA256SUMS 逐项比对，备份被截断/拷坏会在这里停
#   2. 校验库：sqlite PRAGMA integrity_check 必须是 ok
#   3. 先把当前库/附件挪到 .restore-<时间戳>/（不删，出事能退回）
#   4. 落库 + 解附件 + 清 WAL/SHM，最后再跑一次 integrity_check
#
# 用法：
#   SSAI_DATA_DIR=... SSAI_BACKUP_DIR=... ./deploy/restore.sh <批次目录>        # 演练（只校验不动手）
#   SSAI_DATA_DIR=... SSAI_BACKUP_DIR=... ./deploy/restore.sh <批次> --apply    # 真恢复（先停服务）
#
# 铁律：恢复前先停服务。库开着的时候覆盖 app.db，进程还持有旧 inode，写进去的数据会丢。

set -euo pipefail

DATA_DIR="${SSAI_DATA_DIR:-/var/lib/ssai}"
OUT_ROOT="${SSAI_BACKUP_DIR:-/var/backups/ssai}"
BATCH="${1:-}"
APPLY="${2:-}"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
die() { log "失败：$*"; exit 1; }

[ -n "$BATCH" ] || die "用法：restore.sh <批次目录名> [--apply]"
SRC="$OUT_ROOT/$BATCH"
[ -d "$SRC" ] || die "找不到备份批次 $SRC"
command -v sqlite3 >/dev/null || die "没装 sqlite3"

# 1) 清单校验
if [ -f "$SRC/SHA256SUMS" ]; then
  log "校验清单"
  if command -v sha256sum >/dev/null; then
    ( cd "$SRC" && sha256sum -c SHA256SUMS ) || die "清单校验不通过，备份文件已损坏"
  else
    ( cd "$SRC" && shasum -a 256 -c SHA256SUMS ) || die "清单校验不通过，备份文件已损坏"
  fi
else
  die "缺 SHA256SUMS，无法证明备份完整（不接受无清单恢复）"
fi

# 2) 库自检
log "校验备份库"
CHECK="$(sqlite3 "$SRC/app.db" 'PRAGMA integrity_check;')"
[ "$CHECK" = "ok" ] || die "备份库完整性检查不通过：$CHECK"
ROWS="$(sqlite3 "$SRC/app.db" "SELECT (SELECT count(*) FROM lims_entrust)||' 委托 / '||(SELECT count(*) FROM lims_task)||' 任务 / '||(SELECT count(*) FROM lims_report)||' 报告';" 2>/dev/null || echo '读不到行数')"
log "备份内容：$ROWS"

if [ "$APPLY" != "--apply" ]; then
  log "演练模式：校验全部通过，未改动任何文件。加 --apply 才真恢复"
  exit 0
fi

# 3) 真恢复：先兜底再覆盖
[ -f "$DATA_DIR/app.db" ] || log "警告：目标位置没有现有库，按首次部署处理"
mkdir -p "$DATA_DIR"
SAFE="$DATA_DIR/.restore-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$SAFE"
if [ -f "$DATA_DIR/app.db" ]; then
  log "现有库挪到 $SAFE"
  mv "$DATA_DIR/app.db" "$SAFE/app.db"
  [ -f "$DATA_DIR/app.db-wal" ] && mv "$DATA_DIR/app.db-wal" "$SAFE/" || true
  [ -f "$DATA_DIR/app.db-shm" ] && mv "$DATA_DIR/app.db-shm" "$SAFE/" || true
fi
if [ -d "$DATA_DIR/lims-attach" ]; then
  log "现有附件挪到 $SAFE"
  mv "$DATA_DIR/lims-attach" "$SAFE/lims-attach"
fi

log "落库 → $DATA_DIR/app.db"
cp "$SRC/app.db" "$DATA_DIR/app.db"
# 拷过来的库不能带 -wal/-shm，否则 sqlite 会以为还有未归并事务
rm -f "$DATA_DIR/app.db-wal" "$DATA_DIR/app.db-shm"

if [ -f "$SRC/lims-attach.tgz" ]; then
  log "解附件"
  tar -xzf "$SRC/lims-attach.tgz" -C "$DATA_DIR"
fi

FINAL="$(sqlite3 "$DATA_DIR/app.db" 'PRAGMA integrity_check;')"
[ "$FINAL" = "ok" ] || die "恢复后完整性检查不通过，旧数据留在 ${SAFE}，请人工介入"
log "恢复完成：$ROWS"
log "旧数据备份在 ${SAFE}（确认无误后可删）"
log "下一步：启动服务 → 打开 /lims/verify 抽查一份报告能不能验真 → 核对审计链条数"
