#!/usr/bin/env bash
# DB 논리 백업 (pg_dump). 1회 실행 = 1회 백업. 주기 실행은 cron이 담당.
# 사용:  ./scripts/backup-db.sh
# 옵션(환경변수):  BACKUP_DIR(기본 backups)  KEEP(보관 개수, 기본 7)  DBS(기본 "identity core")
set -euo pipefail
cd "$(dirname "$0")/.." # 프로젝트 루트

BACKUP_DIR="${BACKUP_DIR:-backups}"
KEEP="${KEEP:-7}"
DBS="${DBS:-identity core}"
DB_USER="${DB_USER:-app}"
TS="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"

for db in $DBS; do
  svc="${db}-db" # 서비스명 규칙: identity → identity-db
  out="$BACKUP_DIR/${db}-${TS}.dump"
  echo "[backup] $db → $out"
  # -Fc: 커스텀 포맷(압축, pg_restore로 복원). -T: TTY 없이(파이프용)
  docker compose -f docker-compose.db.yml exec -T "$svc" pg_dump -U "$DB_USER" -Fc "$db" > "$out"
  # 오래된 백업 정리: 이 db의 최근 KEEP개만 남김
  ls -1t "$BACKUP_DIR/${db}-"*.dump 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -f
done

echo "[backup] 완료 ($BACKUP_DIR, 최근 ${KEEP}개 보관)"

# ── 서버 밖 보관 (사고 대비, 권장) — 환경에 맞게 주석 해제 ──
# rclone copy "$BACKUP_DIR" ncp:wfm-backups
# aws s3 sync "$BACKUP_DIR" s3://my-bucket/wfm/
