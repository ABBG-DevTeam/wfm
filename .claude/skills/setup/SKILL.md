---
name: setup
description: fullstack-chassis 프로젝트를 처음 받았거나 초기화한 뒤 다시 띄울 때 사용한다. 공유 네트워크 → DB → 백엔드 서비스+관측성 → 프론트엔드를 순서대로 기동하고, 헬스체크·접속 링크까지 검증한다. "프로젝트 세팅", "셋업", "setup", "처음 띄우기", "다시 띄워줘" 같은 요청에 쓴다.
---

# 프로젝트 셋업 (fullstack-chassis)

이 뼈대를 **로컬에서 띄우는** 절차다. 명령은 반드시 정해진 디렉터리에서 실행한다
(백엔드 docker/npm 명령은 모두 `backend/`에서). 각 단계 후 **검증**하고, 실패하면 아래 트러블슈팅을 본다.

> DB는 기본값으로 **번들 Docker Postgres**를 쓴다. 이미 쓰는 외부/관리형 Postgres가 있으면
> "외부 DB 사용" 분기를 따른다(맨 아래).

---

## 0. 사전 점검 (먼저 확인)

```bash
docker info >/dev/null 2>&1 && echo "docker OK" || echo "docker 데몬 미실행 → Docker Desktop 먼저 켤 것"
node --version   # 프론트엔드용 (v18+ 권장)
# 타깃 포트 충돌 확인 (8080 게이트웨이 / 3000 web · 3001 admin / 3300 grafana / 5433·5434·5435 DB)
lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null | grep -E ':(8080|3000|3001|3300|5433|5434|5435|3100)\b' || echo "포트 여유 있음"
```
- 이미 컨테이너가 떠 있는지: `docker ps --format 'table {{.Names}}\t{{.Status}}'` — `msa-chassis-*`가 보이면 이미 기동된 상태다. 다시 띄우려면 먼저 "재시작/초기화" 섹션 참고.

## 1. 공유 네트워크 (한 번만)

```bash
docker network create msa-chassis-net 2>/dev/null || echo "이미 있음"
```
> DB compose와 앱 compose가 이 외부 네트워크 위에서 서로 찾는다.

## 2. 데이터베이스 (번들 Docker Postgres)

```bash
cd backend
docker compose -f docker-compose.db.yml up -d
```
**검증** — 둘 다 `healthy`가 될 때까지 기다린다(보통 10~20초):
```bash
for i in $(seq 1 20); do
  H=$(docker inspect --format '{{.State.Health.Status}}' msa-chassis-db-identity-db-1 2>/dev/null)
  C=$(docker inspect --format '{{.State.Health.Status}}' msa-chassis-db-core-db-1 2>/dev/null)
  Bd=$(docker inspect --format '{{.State.Health.Status}}' msa-chassis-db-billing-db-1 2>/dev/null)
  echo "identity-db=$H core-db=$C billing-db=$Bd"
  [ "$H" = healthy ] && [ "$C" = healthy ] && [ "$Bd" = healthy ] && break; sleep 2
done
```

## 3. 백엔드 서비스 + 관측성

```bash
# backend/ 에서
docker compose up -d --build
```
- 부팅 시 마이그레이션이 자동 적용된다(`migrationsRun:true`) → DB 스키마가 없으면 알아서 생성된다.
- 첫 빌드는 이미지 빌드로 시간이 좀 걸린다.

**검증**:
```bash
sleep 6
curl -s -o /dev/null -w "gateway /health → %{http_code}\n" http://localhost:8080/health
curl -s -o /dev/null -w "swagger /api    → %{http_code}\n" http://localhost:8080/api
curl -s -o /dev/null -w "grafana         → %{http_code}\n" http://localhost:3300/api/health
docker compose ps --format 'table {{.Name}}\t{{.Status}}'
```
모두 200이면 백엔드 정상. (identity :8081, core :8082, billing :8083 은 디버그용 직접 포트 — 127.0.0.1 전용)

## 4. 프론트엔드 (독립 두 앱 — 모노레포 아님)

홈페이지(web)와 관리자(admin)는 **각자 폴더에서 따로** 실행한다.
```bash
# 홈페이지
cd ../frontend/web   && npm install && npm run dev   # http://localhost:3000
# (다른 터미널) 관리자 콘솔
cd ../frontend/admin && npm install && npm run dev   # http://localhost:3001
```
**검증**:
```bash
curl -s -o /dev/null -w "web   → %{http_code}\n" http://localhost:3000
curl -s -o /dev/null -w "admin → %{http_code}\n" http://localhost:3001
```

## 5. (선택) E2E 스모크 테스트 — 핵심 동선이 실제로 도는지

가입 → 로그인 → 아이템 생성(gateway→core→identity gRPC 사용자 검증) → 조회:
```bash
B=http://localhost:8080
curl -s -X POST $B/auth/signup -H 'Content-Type: application/json' \
  -d '{"orgName":"Acme","email":"owner@acme.com","password":"pass1234"}'
TOKEN=$(curl -s -X POST $B/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"owner@acme.com","password":"pass1234"}' \
  | sed -n 's/.*"accessToken":"\([^"]*\)".*/\1/p')
curl -s -X POST $B/items -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"name":"Demo"}' -w "\n생성 OK\n"
curl -s $B/items -H "Authorization: Bearer $TOKEN" -w "\n조회 OK\n"
```
> 테스트 데이터를 남기기 싫으면 끝나고 비운다:
> `docker exec msa-chassis-db-identity-db-1 psql -U app -d identity -c 'TRUNCATE users, organizations CASCADE;'`
> `docker exec msa-chassis-db-core-db-1 psql -U app -d core -c 'TRUNCATE items CASCADE;'`

## 6. 접속 링크 (사용자에게 안내)

| 대상 | URL |
|------|-----|
| 홈페이지 (web) | http://localhost:3000 |
| 관리자 콘솔 (admin) | http://localhost:3001 |
| 백엔드 게이트웨이 | http://localhost:8080 |
| Swagger API 문서 | http://localhost:8080/api |
| Grafana (로그) | http://localhost:3300 → Explore → Loki → `{service="gateway"}` |
| 헬스 | gateway `:8080/health` · identity `:8081/health` · core `:8082/health` · billing `:8083/health` |

(루트 `ENDPOINTS.md`에 더 자세한 링크·명령 모음이 있다.)

---

## 트러블슈팅 (흔한 실패)

- **docker 데몬 미실행** → `Cannot connect to the Docker daemon`. Docker Desktop을 켠다.
- **포트 충돌** (8080/3000/3001/3300/5433/5434/5435) → 점유 프로세스 종료하거나, compose의 `${...PORT}` env로 포트 변경.
- **DB가 healthy 안 됨** → `docker compose -f docker-compose.db.yml logs`. 볼륨이 깨졌으면 초기화(아래).
- **`database "app" does not exist` 로그** → 무해. (해결됨: 헬스체크에 `-d` 지정. 옛 컨테이너면 DB compose 재생성)
- **Loki `/ready`가 503** → `"waiting for 15s after being ready"` 표준 메시지로 무해. 로그 수집은 정상.
- **Grafana에 로그 안 보임** → 라벨은 `compose_service`가 아니라 **`service`** 다. 쿼리: `{service="gateway"}`.
- **마이그레이션 에러** → 빈 DB로 초기화 후 재기동(아래)이 가장 깔끔하다.

## 재시작 / 초기화

```bash
cd backend
# 앱만 재시작 (데이터 유지)
docker compose restart
# 앱 내리기 (데이터 유지)
docker compose down
# 완전 초기화: 앱·DB 내리고 DB 볼륨까지 삭제 → 다음 기동 때 빈 스키마로 새로 마이그레이션
docker compose down && docker compose -f docker-compose.db.yml down -v
docker volume rm msa-chassis_loki-data 2>/dev/null || true   # 로그까지 비우려면
# 이후 1~4단계 다시 실행
```

## 외부/관리형 DB 사용 (번들 DB 대신)

운영처럼 별도 Postgres를 쓸 때:
1. `docker-compose.db.yml`은 **띄우지 않는다**(2단계 건너뜀).
2. 그 Postgres에 `identity`, `core`, `billing` 세 database를 만든다.
3. `backend/.env`에서 DB 호스트를 그 서버로 지정 — `IDENTITY_DB_HOST`/`CORE_DB_HOST`/`BILLING_DB_HOST`
   (관리형 DB도 동일). (`.env.example` 참고. 운영 비밀값 `JWT_SECRET`/`DB_PASSWORD`도 반드시 교체)
4. 3단계부터 진행 — 앱이 부팅하며 그 DB에 마이그레이션을 적용한다.
