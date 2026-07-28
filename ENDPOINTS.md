# 확인용 엔드포인트 모음 (로컬)

로컬에서 띄운 wfm-platform의 동작 확인 링크. (마지막 검증: 2026-07-27 — 아래 스모크 전 구간 실행 확인)

## 진입점 / UI
| 대상 | URL | 비고 |
|------|-----|------|
| **홈페이지 (web)** | http://localhost:3009 | 공개 앱 (`frontend/web`, 독립 앱) |
| **관리자 콘솔 (admin)** | http://localhost:3010 | 내부 운영 도구 (`frontend/admin`, 독립 앱·noindex) |
| **백엔드 게이트웨이** | http://localhost:8085 | 외부에 노출되는 유일한 진입점 |
| **Swagger API 문서** | http://localhost:8085/api | 33개 라우트. 토큰이 새로고침 후에도 유지됨 |
| **Grafana** | http://localhost:3300 | 익명 Admin. 로그 조회(Explore → Loki) |

> **API 프리픽스는 `/api/v1`** 입니다 (`/health`만 예외). 예: `http://localhost:8085/api/v1/sites`

## 헬스체크
| 서비스 | URL | 기대값 |
|--------|-----|--------|
| gateway | http://localhost:8085/health | `{"status":"ok","service":"gateway"}` |
| identity (직접) | http://localhost:8081/health | 디버그용 직접 접속 (gRPC 50051은 내부 전용) |
| core (직접) | http://localhost:8082/health | 디버그용 직접 접속 |
| Loki | http://localhost:3100/ready | 준비되면 `ready` |
| Grafana | http://localhost:3300/api/health | `{"database":"ok",...}` |

## 데이터 저장소 (분리된 compose)
| 대상 | 호스트 포트 | 컨테이너 |
|----|-----------|----------|
| identity-db | localhost:5433 | wfm-db-identity-db-1 |
| core-db | localhost:5434 | wfm-db-core-db-1 |
| redis | localhost:6379 | wfm-db-redis-1 |

## 응답 형태 (전 라우트 공통)

성공이든 실패든 **같은 봉투**로 나온다. 프론트는 `code`로 분기한다(`message`는 표시용).
```json
{ "code": "SUCCESS", "message": "성공했습니다.", "statusCode": 200, "payload": { } }
{ "code": "SITE_NOT_FOUND", "message": "현장을 찾을 수 없습니다.", "statusCode": 404 }
```

## 다국어 (국문/영문)

`x-lang: en` 또는 `Accept-Language: en` 헤더를 주면 `message`가 영문으로 나온다. 기본 `ko`.
```bash
B=http://localhost:8085/api/v1
curl -s $B/sites/00000000-0000-4000-8000-000000000000 -H "Authorization: Bearer $TOKEN"
#  → {"code":"SITE_NOT_FOUND","message":"현장을 찾을 수 없습니다.","statusCode":404}
curl -s $B/sites/00000000-0000-4000-8000-000000000000 -H "Authorization: Bearer $TOKEN" -H 'x-lang: en'
#  → {"code":"SITE_NOT_FOUND","message":"Site not found.","statusCode":404}
```
번역문은 `backend/i18n/{ko,en}/response.json`. 언어 추가는 폴더 추가 + `SUPPORTED_LANGUAGES`에 등록.

## API 스모크 테스트 (전체 흐름)

```bash
B=http://localhost:8085/api/v1
J='Content-Type: application/json'

# 1) 가입 (조직 + owner 생성)
curl -X POST $B/auth/signup -H "$J" \
  -d '{"orgName":"더블유에프엠건설","email":"admin@wfm.co.kr","password":"password123"}'

# 2) 로그인 → payload.accessToken
TOKEN=$(curl -s -X POST $B/auth/login -H "$J" \
  -d '{"email":"admin@wfm.co.kr","password":"password123"}' \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['payload']['accessToken'])")
A="Authorization: Bearer $TOKEN"

# 3) 협력사 → 현장 → 협력사 투입 → 근로자
curl -X POST $B/contractors -H "$A" -H "$J" \
  -d '{"name":"대한전기공사","businessNo":"1234567890","type":"sub","trade":"전기"}'
curl -X POST $B/sites -H "$A" -H "$J" \
  -d '{"name":"판교 오피스 신축공사","code":"PG-2026-01","startDate":"2026-03-02"}'
curl -X POST $B/sites/<SITE_ID>/contractors -H "$A" -H "$J" -d '{"contractorId":"<CONTRACTOR_ID>","trade":"전기"}'
curl -X POST $B/workers -H "$A" -H "$J" \
  -d '{"contractorId":"<CONTRACTOR_ID>","name":"홍길동","trade":"전기공","position":"반장"}'

# 4) 출역 일괄 등록 (같은 현장·근로자·날짜는 덮어쓴다 = upsert)
curl -X POST $B/attendances -H "$A" -H "$J" \
  -d '{"siteId":"<SITE_ID>","workDate":"2026-07-27","items":[{"workerId":"<W1>"},{"workerId":"<W2>"}]}'

# 5) 안전점검 + 지적사항 동시 등록 (한 트랜잭션) — 감점은 severity 기본배점이 자동 적용
curl -X POST $B/inspections -H "$A" -H "$J" -d '{
  "siteId":"<SITE_ID>","contractorId":"<CONTRACTOR_ID>","type":"daily",
  "inspectedAt":"2026-07-27T09:00:00+09:00","result":"fail",
  "findings":[
    {"category":"fall","severity":"critical","description":"3층 개구부 안전난간 미설치","workerId":"<W1>"},
    {"category":"ppe","severity":"major","description":"안전모 미착용","workerId":"<W2>"}]}'

# 6) 미조치 지적사항 조회 → 조치 처리
curl "$B/findings?status=open" -H "$A"
curl -X PATCH $B/findings/<FINDING_ID> -H "$A" -H "$J" -d '{"status":"resolved"}'

# 7) 아차사고 신고 → 조치 후 종결 (조치 없이 closed는 400으로 막힌다)
curl -X POST $B/near-misses -H "$A" -H "$J" -d '{
  "siteId":"<SITE_ID>","workerId":"<W1>","occurredAt":"2026-07-27T14:20:00+09:00",
  "category":"falling_object","riskLevel":"high","description":"2층 자재 낙하"}'
curl -X PATCH $B/near-misses/<ID> -H "$A" -H "$J" -d '{"status":"closed","action":"낙하물 방지망 보강"}'

# 8) 안전교육 + 이수자
curl -X POST $B/educations -H "$A" -H "$J" -d '{
  "siteId":"<SITE_ID>","type":"toolbox","title":"고소작업 안전수칙 TBM",
  "heldAt":"2026-07-27T08:00:00+09:00","durationMinutes":30,"workerIds":["<W1>"]}'

# 9) 대시보드 (owner/admin 전용)
curl "$B/dashboard/summary"                  -H "$A"   # 요약 카드
curl "$B/dashboard/sites/risk"               -H "$A"   # 현장 위험도 + 5단계 경보
curl "$B/dashboard/contractors/ranking"      -H "$A"   # 협력사 안전등급 순위
curl "$B/dashboard/workers/penalty-ranking"  -H "$A"   # 개인 감점 순위
curl "$B/dashboard/hazards"                  -H "$A"   # 위험요인 분류별 집계
curl "$B/dashboard/attendance/by-trade"      -H "$A"   # 직종별 출역 현황
```

### 위험도·등급 산식 검증 예 (실측)
위 스모크대로 넣으면(치명 1건 + 중대 1건 미조치, 아차사고 high 1건, 출역 2명 중 1명 교육이수):

| 지표 | 계산 | 결과 |
|---|---|---|
| 현장 위험도 | 지적 `15+8=23` + 아차사고 `10` + 교육미이수 `50%×0.3=15` | **48 → 주의(warning)** |
| 협력사 안전점수 | `100 − 23 − 10 − 50%×0.2(=10)` | **57 → E등급** |
| 개인 감점(홍길동) | 지적 `15` + 아차사고 high `10` | **25 → C등급** |

산식은 `apps/core/src/domain/dashboard/scoring.ts`, 배점표는 `domain/inspections/penalty.ts`에 있다.

## 파일 업로드 (S3 presigned — 파일이 서버를 거치지 않음)
```bash
# 1) 업로드 URL 발급
curl "$B/files/upload-url?category=inspection&extension=jpg" -H "$A"
#    → { payload: { uploadUrl, objectKey, expiresIn } }
# 2) 클라이언트가 uploadUrl로 직접 PUT (서버 미경유)
curl -X PUT "<uploadUrl>" --upload-file ./photo.jpg
# 3) 첨부 확정 (temp → 영구 버킷 이동 + 대상 연결)
curl -X POST $B/attachments -H "$A" -H "$J" -d '{
  "ownerType":"inspection","ownerId":"<INSPECTION_ID>",
  "objectKey":"<objectKey>","fileName":"3층-개구부.jpg","caption":"조치 전"}'
curl "$B/attachments?ownerType=inspection&ownerId=<INSPECTION_ID>" -H "$A"
```
> `S3_*` 환경변수가 없으면 파일 기능만 비활성이고 부팅은 정상이다 —
> 호출 시 `503 FILE_STORAGE_NOT_CONFIGURED`가 나온다.

## 세션 (액세스 15분 + 리프레시 쿠키 14일)

```bash
B=http://localhost:8085/api/v1
# 로그인 — accessToken은 본문, 리프레시는 httpOnly 쿠키(wfm.rt)로 온다
curl -s -c jar.txt -X POST $B/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@wfm.co.kr","password":"password123"}'
#  → payload: { accessToken, userId, orgId, email, role }   ← refreshToken은 본문에 없다

curl -s -b jar.txt -c jar.txt -X POST $B/auth/refresh   # 갱신(리프레시 1회용 회전)
curl -s -b jar.txt -X POST $B/auth/logout               # 이 세션 폐기 + 쿠키 삭제
curl -s -X POST $B/auth/logout-all -H "Authorization: Bearer $TOKEN"  # 전 기기 로그아웃

docker exec wfm-db-redis-1 redis-cli --scan --pattern 'session:*'     # 살아 있는 세션
```

| 시나리오 | 기대 |
|---|---|
| 같은 리프레시로 두 번 갱신 | **401** `AUTH_SESSION_REVOKED` + 그 사용자 세션 **전부** 폐기 |
| 로그아웃 후 갱신 | **401** (세션 없음) |
| 리프레시 토큰을 `Authorization: Bearer`로 | **401** `AUTH_TOKEN_INVALID` (`typ` 검사) |
| 쿠키 없이 갱신 | **401** `AUTH_REFRESH_REQUIRED` |

> 전 구간 자동 확인: `npm run audit:session`. auth 라우트는 IP당 1분 10회라 연달아 두 번 돌리면 429다.

## 권한(RBAC) 확인
| 시나리오 | 기대 |
|---|---|
| 토큰 없이 `/sites` | **401** `AUTH_TOKEN_REQUIRED` |
| member가 현장 등록 | **403** `AUTH_ROLE_REQUIRED` (마스터 쓰기는 owner/admin) |
| member가 대시보드 조회 | **403** `AUTH_ROLE_REQUIRED` |
| member가 현장 **목록** 조회 | **200** — 마스터는 조직 전원 조회 가능 |
| member가 점검 목록 조회 | **200, 본인 등록분만** (owner는 조직 전체) |
| admin이 owner 역할 부여 | **403** — 권한상승 차단 (`canAssignRole`) |
| auth 라우트 IP당 1분 10회 초과 | **429** `TOO_MANY_REQUESTS` (그 외 100회) |

## Grafana에서 로그 보기
- Explore → 데이터소스 Loki → 쿼리 예: `{service="gateway"}`, `{service="identity"}`, `{service="core"}`
- 라벨: `service`(compose 서비스명), `container`(컨테이너명)
- 한 요청을 서비스 경계 넘어 추적: 응답 헤더 `x-correlation-id` 값으로 검색

## Redis 확인 (캐시 · 전역 rate limit)
```bash
docker exec wfm-db-redis-1 redis-cli --scan --pattern 'wfm:dash:*'   # 대시보드 집계 캐시 (TTL 60초)
docker exec wfm-db-redis-1 redis-cli ping
```
Redis가 죽어도 앱은 동작한다 — 캐시는 원본 조회로, rate limit은 인메모리로 폴백한다.

## 운영 명령 (backend/)
```bash
docker compose ps                 # 상태 확인
docker compose logs -f gateway    # 실시간 로그
docker compose up -d --build      # 재빌드/기동
docker compose down               # 앱만 중지 (데이터 저장소는 별도 compose라 유지)
```
