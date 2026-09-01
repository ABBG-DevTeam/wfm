#!/usr/bin/env bash
# 프로젝트(뼈대) 이름을 한 번에 바꾼다.
# 현재 이름(package.json의 name)을 새 이름으로 전부 치환:
#   package.json · docker-compose.yml · k8s/*.yaml · docs/*.md
# 이미지/컨테이너/네임스페이스/클러스터 이름이 모두 이 한 토큰을 따라간다.
#
# 사용법:  scripts/rename-project.sh <새-이름>
#   예)    scripts/rename-project.sh myshop
set -euo pipefail

NEW="${1:-}"
if [[ -z "$NEW" ]]; then
  echo "사용법: $0 <새-프로젝트명>   (예: $0 myshop)"
  exit 1
fi
# Docker/k8s 이름 규칙(DNS-1123): 소문자/숫자/하이픈, 영문으로 시작
if ! [[ "$NEW" =~ ^[a-z][a-z0-9-]*$ ]]; then
  echo "❌ 이름은 소문자/숫자/하이픈만, 영문으로 시작해야 합니다 (예: myshop, msa-shop)."
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OLD="$(node -p "require('$ROOT/package.json').name")"
if [[ "$OLD" == "$NEW" ]]; then
  echo "이미 '$NEW' 입니다. 변경 없음."
  exit 0
fi

# macOS(BSD sed) vs Linux(GNU sed) 호환
if [[ "$(uname)" == "Darwin" ]]; then SEDI=(-i ''); else SEDI=(-i); fi

echo "프로젝트명 변경:  $OLD  →  $NEW"
# 소스(apps/libs)까지 훑어 하드코딩된 프로젝트명(예: Swagger 제목)도 함께 치환
FILES=$(grep -rl "$OLD" \
  "$ROOT/package.json" "$ROOT/docker-compose.yml" "$ROOT/docker-compose.db.yml" \
  "$ROOT/apps" "$ROOT/libs" "$ROOT/docs" "$ROOT/README.md" 2>/dev/null || true)
for f in $FILES; do
  sed "${SEDI[@]}" "s/$OLD/$NEW/g" "$f"
  echo "  ✓ $f"
done

cat <<EOF

✓ 내용 치환 완료. 이제 아래를 실행하세요:

  # (선택) 폴더명도 변경
  mv "$ROOT" "\$(dirname "$ROOT")/$NEW"

  # 공유 네트워크 + DB + 앱 재기동 (이미지가 $NEW-gateway/identity/core 로 생성됨)
  docker network create $NEW-net 2>/dev/null || true
  docker compose -f docker-compose.db.yml up -d
  docker compose up --build -d
EOF
