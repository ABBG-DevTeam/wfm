# CLAUDE.md

이 저장소에서 작업하는 Claude(및 사람)를 위한 안내다.

## 프로젝트
**`wfm-platform`** — 건설현장 **안전관리 관리자** 플랫폼. `fullstack-chassis` 뼈대를 포크해 도메인을 채운 것.
```
backend/    NestJS 3서비스 — gateway(진입점) · identity(인증·테넌시) · core(안전관리 도메인) + 관측성
frontend/   독립 두 앱 — web(홈페이지 :3000) · admin(관리자 콘솔 :3001)
.github/    CI/CD (백엔드 test → self-hosted 러너 배포)
```
> 결제(billing)는 이 제품에 없어 **떼어냈다**. 도메인 서비스는 `core` 하나뿐 — 안전관리가 한 덩어리라 쪼갤 경계가 아직 없다.

## 실행
```bash
# 백엔드
cd backend
docker network create wfm-net 2>/dev/null || true
docker compose -f docker-compose.db.yml up -d   # Postgres × 2 + Redis
docker compose up -d --build                    # 서비스+관측성 → :8080, Swagger /api, Grafana :3300
# 프론트엔드 (독립 두 앱 — 각자 폴더에서 실행, 모노레포 아님)
cd frontend/web   && npm install && npm run dev   # 홈페이지 :3000
cd frontend/admin && npm install && npm run dev   # 관리자 콘솔 :3001 (검색엔진 차단)
```

## 백엔드 명령어 (`backend/`에서)
```bash
npm test · npm run build · npm run openapi
npm run smoke      # 전 구간 스모크 (컨테이너가 떠 있어야 한다)
npm run audit      # 무결성 감사(참조·전이·집계) + 소속 기반 접근 감사
npm run audit:session -- <이메일> <비번>   # 세션 감사(리프레시 회전·재사용 감지·로그아웃)
npm run seed:demo -- --email <owner> --password <비번>   # 원본 기준 데모 데이터 시딩(멱등)
npm run mig:gen:core       # 마이그레이션 생성 (identity도 동일)
./scripts/backup-db.sh     # DB 백업
```

## 핵심 규칙 (꼭 지킬 것)
- **백엔드는 `backend/`에 있다.** docker compose·npm 명령은 모두 `backend/`에서 실행.
- **Docker Compose 기반.** 멀티 서버 확장은 Docker Swarm. (쿠버네티스 미사용)
- **NestJS 모노레포는 `webpack:true` 필수**(`nest-cli.json`) — `@app/*` 별칭 런타임 해석용.
- **엔티티의 union 타입 컬럼엔 `type: 'varchar'`를 반드시 명시.** TS union은 리플렉션에서 `Object`로
  나와 webpack 번들에서 TypeORM이 부팅에 실패한다. **ts-node로는 통과해서 컨테이너에서만 터진다.**
- **엔티티는 `TenantBaseEntity`를 상속.** id(uuid)·tenantId·createdBy·createdAt·updatedAt이 강제된다.
- **스키마는 마이그레이션으로**(`synchronize:false`). 런타임은 명시적 배럴(`apps/<svc>/src/migrations/index.ts`).
  생성된 마이그레이션에 `CREATE EXTENSION "uuid-ossp"` 수동 추가.
- **API 프리픽스 `/api/v1`** (health 제외). `API_PREFIX`로 변경 가능.
- **응답은 항상 봉투** `{ code, message, statusCode, payload? }` — 성공은 게이트웨이 인터셉터가,
  실패는 전역 예외 필터가 만든다. **프론트는 `message`가 아니라 `code`로 분기할 것.**
- **에러는 문장이 아니라 코드로 던진다**: `throw AppException.notFound(RESPONSE_CODE.SITE_NOT_FOUND)`.
  번역은 게이트웨이 한 곳에서만 한다(`i18n/<lang>/response.json`).
- **포트**: 게이트웨이 8080, 프론트 3000/3001, Grafana 3300, DB 5433·5434, Redis 6379.
  공유 네트워크 `wfm-net`. 데이터 저장소는 앱과 분리(`docker-compose.db.yml`).
- **보안 1급**: 로그 마스킹·rate limit(Redis 공유)·helmet·CORS·RBAC 적용됨. 토큰/비번 로그에 남기지 말 것.
- **Redis는 없어도 동작해야 한다.** 캐시 실패는 삼키고 원본을 조회하고, rate limit은 인메모리로 폴백한다.
- **CI/CD는 self-hosted 러너**. CD 비밀값은 서버 `~/wfm.env`.

## 도메인 모델 (화면이 스펙이다)
가디언 원본 화면을 분석해 역산한 구조다. **`frontend/web`의 화면이 정본**이고 백엔드가 그걸 따른다.
```
평가표(Evaluation) → 분류 → 항목        진단 항목 마스터. 배점은 소수(0.1~0.25).
  └ 현장(Site)이 가점표·감점표를 1개씩 배정 + 라인 + 직무별 필수서류 정의
      └ 업체(Contractor: above/under) ─ 기술인(Engineer) ─ 제출서류
          └ 진단(Diagnostic) 4종 = 개인/업체 × 가점/감점 → 승인 → 대시보드 집계
```
**반드시 지킬 것 세 가지** (셋 다 조용히 틀리고, 틀린 채로 사람 평가에 쓰인다):
1. **배점은 소수다.** `decimalColumn()`을 쓴다 — pg가 numeric을 문자열로 주므로 변환기 없이는
   `0.2 + 0.15`가 `"0.20.15"`가 된다. `@IsInt`를 쓰면 전부 400.
2. **점수는 서버가 계산한다.** 항목 배점 × 건수. 클라이언트가 보낸 점수는 받지 않는다.
   확정 시점의 배점·항목명을 진단에 **스냅샷**으로 굳힌다(평가표를 고쳐도 과거 점수 불변).
3. **집계 대상은 approved·confirmed뿐이다.** 대기·반려 건이 순위에 섞이면 이의제기 중인
   감점이 이미 반영돼 버린다.

**서류 신호등(🔴🟡🟢)은 파생값이다.** 현장의 직무별 필수서류 × 기술인 제출서류의 만료일로 계산.
가장 나쁜 서류 하나가 그 사람의 상태를 결정한다. 만료는 이벤트 없이 일어나므로 조회 시점에
상한 캐시를 고친다(`EngineersService.refreshStale`).

**코드값은 `libs/contracts/src/domain-codes.ts` ↔ `frontend/web/src/domain/codes.ts`가 1:1이어야 한다.**
한쪽만 고치면 필터가 조용히 빈 결과를 준다.

## 참조 무결성
**FK가 없으면 앱이 잊어버린다.** 초판엔 외래키가 0개였고, 그 결과 기술인을 지워도 제출서류가,
VOC를 지워도 코멘트가 남았다. `1785300000000-ForeignKeys` 마이그레이션이 33개를 건다:
- **CASCADE** — 부모 없이는 의미가 없는 것 (제출서류·VOC 코멘트·평가표 항목·진단 이력)
- **RESTRICT** — 진단이 참조하는 현장·업체·기술인·항목. **안전관리 기록은 대상을 잃으면 안 된다**
- **SET NULL** — 없어도 되는 부가 정보 (진단의 라인, 공지의 현장)

FK만으로는 **테넌트 격리를 못 지킨다** (남의 조직 id도 유효한 FK다).
그래서 진단 등록은 `assertRefs`로 모든 참조를 이 테넌트 안에서 실제로 읽어 확인한다.
안 하면 양쪽 화면 어디에도 안 보이는 유령 데이터가 생긴다.

## 집계 캐시
쓰기가 성공하면 **전역 인터셉터**가 그 조직의 `dashboard:{orgId}:*`를 버린다
(`CacheInvalidationInterceptor`). 서비스마다 부르게 하면 새 모듈에서 빠뜨리고,
그 화면에서만 조용히 옛 숫자가 나온다. TTL(60초)만 믿으면 **방금 고친 값이 안 보여서**
사용자가 저장이 안 된 줄 안다.

## TypeORM 쿼리빌더 함정
`select('a.workDate::text')` — 캐스팅을 붙이는 순간 별칭 해석이 꺼져 원문 그대로 나가고,
Postgres가 따옴표 없는 식별자를 소문자로 접어 `a.workdate does not exist`로 터진다.
→ 캐스팅할 땐 **컬럼명을 큰따옴표로**: `a."workDate"::text`

## 게이트웨이 DTO 함정 (한 번 밟았다)
게이트웨이 DTO는 **Swagger 문서 전용**이고 검증은 core가 한다. 그래서 class-validator
데코레이터가 없는데, `ValidationPipe({ whitelist: true })`는 **검증 데코레이터가 없는 속성을
전부 잘라낸다** → 본문이 `{}`로 core에 도착해 400이 난다(원인은 게이트웨이인데 core가 탓을 먹는다).
→ 본문 파라미터는 `@Body() body: Record<string, unknown>`으로 두고 문서는 `@ApiBody({ type })`로 붙인다.

## 라우트 순서 함정
`/engineers/search`·`/diagnostics/lookup/*`는 **`:id`보다 먼저** 선언해야 한다. 아래 두면
'search'가 id로 잡혀 404가 난다. 이런 하위 라우트가 있는 리소스는 `createCrudProxy` 공장 대신
손으로 쓴다(라우트 순서 = 클래스 본문의 선언 순서).

## 세션 — 액세스 15분 + 리프레시 14일(Redis)
토큰이 **두 개**다. 하나로 합치면 "짧게 잡으면 15분마다 재로그인, 길게 잡으면 로그아웃이
안 먹는" 양자택일이 된다.

| | 수명 | 어디에 | 무엇이 지키나 |
|---|---|---|---|
| 액세스 | 15분 | localStorage + `Authorization` 헤더 | 서명·exp만 본다(게이트웨이, 상태 없음) |
| 리프레시 | 14일 | **httpOnly 쿠키** `wfm.rt` (경로 `/api/v1/auth`) | Redis 세션 키 `session:{userId}:{jti}` |

- **회전(rotation)**: `POST /auth/refresh`는 리프레시를 1회용으로 소비하고 새로 발급한다.
  소비는 Redis `DEL` 반환값으로 판정한다 — GET 후 DEL로 나누면 동시 요청 둘이 같이 통과한다.
- **재사용 감지**: 이미 쓴 리프레시가 다시 오면 그 사용자 세션을 **전부** 폐기한다
  (`AUTH_SESSION_REVOKED`). 그래서 프론트의 갱신은 **single-flight**여야 한다 — 만료 시점에
  화면 하나가 API를 여럿 부르는데 각자 갱신하면 서로를 재사용으로 만들어 세션이 통째로 끊긴다.
- **로그아웃**은 `POST /auth/logout`(이 세션) · `/auth/logout-all`(전 기기). 쿠키는 실패해도 지운다.
- **액세스 토큰은 즉시 못 끊는다.** 게이트웨이는 Redis를 보지 않는다 — 그래야 Redis가 죽어도
  로그인 세션이 살아 있다. 대신 수명을 15분으로 잡아 그게 최대 지연이다. 즉시 차단이 필요해지면
  denylist를 붙여야 하고, 그 순간 게이트웨이가 Redis에 의존하게 된다(트레이드오프).
- **리프레시를 Bearer로 쓰는 경로를 막는다**(`typ: 'refresh'` 검사). 같은 비밀키로 서명돼 있어
  이 검사가 없으면 14일 토큰이 모든 API의 열쇠가 된다.
- Redis가 없으면(`REDIS_HOST` 미설정) 세션은 **인메모리 폴백** — 단일 프로세스 개발 전용이다.
  운영은 Redis 필수(복제본마다 세션이 갈린다). 세션은 캐시와 달리 **실패를 삼키지 않는다**.
- 검증: `npm run audit:session` (로그인→회전→재사용 감지→로그아웃을 실제로 찔러 본다)

## 역할(RBAC) 의미 매핑
뼈대의 `owner/admin/member`를 이름 그대로 쓴다(도메인 용어로 바꾸면 템플릿이 오염된다).

| 역할 | 안전관리에서의 의미 | 권한 |
|---|---|---|
| `owner` | 조직 관리자 | 전부 |
| `admin` | **안전관리자** | 마스터 쓰기 + 대시보드 + 활동 전체 조회 |
| `member` | 현장 담당자 | 활동 등록 가능, 조회는 **본인 등록분만**. 마스터는 조회만 |

## 데이터 접근 정책 — **소속 기반** (원본 가디언과 같은 방식)
접근 축은 "누가 등록했나"가 **아니라** "누구에 관한 기록인가"다.
`apps/core/src/domain/principal.guard.ts` **한 곳**에서 관리한다.

| 주체 | 판별 | 보이는 범위 |
|---|---|---|
| 관리자 | 업체·기술인에 안 묶인 owner/admin | 전부 |
| 원도급사 | `contractor.userId` (type=above) | 자기가 수행하는 현장 |
| 하수급사 | `contractor.userId` (type=under) | 자기 업체에 관한 기록 |
| 기술인 | `engineer.userId` | 본인에 관한 기록 |

**등록자 기준(`scopeByRole`)을 쓰면 안 된다.** 감점은 남이 매기고 당사자가 봐야 한다 —
등록자로 막으면 하수급사가 자기 감점을 못 본다(실제로 이렇게 만들었다가 0건이 나왔다).
그 함수는 `createdByScope`로 남겨 뒀지만 이 도메인에서는 쓰지 않는다.

**소속이 안 묶인 계정은 전부 거부한다**(403 `PRINCIPAL_NOT_LINKED`, fail-closed).

**한 리소스 안에서 스코프를 섞지 말 것.** 목록만 좁히고 상세를 안 좁히면 `/:id`로
그대로 읽힌다(IDOR). list·get·update·remove가 전부 같은 필터를 써야 한다 —
실제로 출역·건설기계가 어긋나 있었다.

**대시보드 캐시 키에 주체가 들어간다.** 안 넣으면 같은 조직·같은 기간이라는 이유로
하수급사가 관리자의 캐시를 받는다 — 범위를 아무리 잘 걸어도 한 줄로 샌다.

## 새 기능 추가 루틴 (백엔드)
1. `libs/contracts/src/domain-codes.ts`에 열거값 추가 — **프론트 `codes.ts`와 같은 값으로**
2. `apps/core/src/entities/`에 엔티티(+배럴 등록) → `npm run mig:gen:core` → 마이그레이션 배럴 등록
   (생성된 파일에 `CREATE EXTENSION "uuid-ossp"` 수동 추가)
3. `apps/core/src/domain/<리소스>/`에 module·service·controller·dto
4. `apps/gateway/src/domain.proxy.controller.ts` — 표준 CRUD면 `createCrudProxy({...})` 한 줄,
   하위 라우트가 있으면 손으로. `domain.dto.ts`에 `@ApiProperty` DTO(문서 전용)
5. 에러 코드는 `libs/common/src/i18n/response-code.ts` + `i18n/{ko,en}/response.json` 양쪽에 추가
6. `npm run openapi`(게이트웨이가 떠 있어야 한다) → 테스트 추가 → 문서 갱신

## 문서
- `README.md`(루트) — 풀스택 개요 · `ENDPOINTS.md` — 로컬 확인용 링크·curl 모음
- `backend/README.md` — 백엔드 사용 상세
- 공유: `backend/docs/{deployment,service-contract}.md` · 비공유(루트): `docs/{architecture,msa-stack-map}.md`
