#!/usr/bin/env bash
# DB 복원 (pg_restore). backup-db.sh로 만든 덤프를 되돌린다.
# 사용:  ./scripts/restore-db.sh <덤프파일> <db이름>
#   예:  ./scripts/restore-db.sh backups/core-20260623-030000.dump core
set -euo pipefail
cd "$(dirname "$0")/.."

DUMP="${1:-}"
DB="${2:-}"
DB_USER="${DB_USER:-app}"

if [[ -z "$DUMP" || -z "$DB" ]]; then
  echo "사용법: $0 <덤프파일> <db이름(identity|core)>"
  echo "  예:  $0 backups/core-20260623-030000.dump core"
  exit 1
fi
if [[ ! -f "$DUMP" ]]; then
  echo "❌ 덤프 파일이 없습니다: $DUMP"
  exit 1
fi

svc="${DB}-db"
echo "[restore] $DUMP → $DB (--clean: 기존 객체 교체)"
# --clean --if-exists: 기존 테이블을 지우고 덤프로 재생성 → 깔끔히 덮어씀
docker compose -f docker-compose.db.yml exec -T "$svc" pg_restore -U "$DB_USER" -d "$DB" --clean --if-exists < "$DUMP"
echo "[restore] 완료."
