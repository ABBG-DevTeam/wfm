# 서비스 합류 규격 (Service Integration Contract)

> 이 뼈대의 경계는 **"NestJS"가 아니라 "계약"** 이다. NestJS는 현재 서비스들의 *구현*일 뿐.
> **어떤 언어/플랫폼(Python·Go·Java·Rust…)이든 이 규격만 지키면 1급 서비스로 합류**한다.

## 0. 한눈에 — 합류 체크리스트

- [ ] 게이트웨이 뒤에서 **신원 헤더를 신뢰**한다 (직접 JWT 검증 안 함)
- [ ] **HTTP(외부) / gRPC(내부)** 계약을 따른다
- [ ] **자기 DB**만 쓴다 (다른 서비스 DB 직접 접근 ❌)
- [ ] **JSON 로그 + correlation-id**를 stdout에 찍는다
- [ ] **테넌트 + 역할 스코프**를 적용한다 (2단계 접근통제)
- [ ] **컨테이너**로 패키징하고 네트워크/URL로 연결한다
- [ ] 게이트웨이에 **프록시 라우트 + `*_HTTP_URL`** 을 등록한다
- [ ] `GET /health` 를 제공한다

---

## 1. 신원 & 인증 (트러스트 경계)

게이트웨이가 **유일한 트러스트 경계**다. 게이트웨이가 JWT를 검증하고, 검증된 신원을 **헤더로 주입**한다. 다운스트림 서비스는 토큰이 아니라 이 헤더를 신뢰한다.

| 헤더 | 의미 |
|---|---|
| `x-org-id` | 조직(테넌트) id |
| `x-user-id` | 사용자 id |
| `x-user-role` | 역할 (`owner`/`admin`/`member`) |
| `x-correlation-id` | 요청 추적 id (로그에 그대로 실어 전파) |

- **규칙**: 보호 엔드포인트는 이 헤더가 없으면 **거부(fail-closed)**. (core/billing 컨트롤러 참고)
- **JWT payload 스펙** (직접 검증이 필요한 원격 서비스용): `{ sub: userId, orgId, email, role, iat, exp }`, 알고리즘 **HS256**, 키 `JWT_SECRET`(게이트웨이·identity와 동일).
- **게이트웨이를 못 거치는 원격 서비스**라면: ① 사설망(VPC/터널) + 헤더 신뢰, 또는 ② JWT 직접 검증, 또는 ③ mTLS/서명 토큰.

## 2. 통신 계약

| 방향 | 방식 |
|---|---|
| 클라이언트 → 서비스 (외부) | **항상 게이트웨이 경유 HTTP/JSON.** 게이트웨이에 프록시 라우트 추가 |
| 서비스 ↔ 서비스 (내부) | **gRPC + protobuf.** 계약은 `libs/contracts/*.proto`(단일 진실). 예: `identity.proto`의 `GetUser` |
| 느슨한 결합 / 비동기 | **이벤트(Kafka, 로드맵 "나중")** — 이질적 플랫폼 연동에 가장 안전 |

- gRPC가 어려운 플랫폼이면 내부도 HTTP 허용(차선).
- **에러 전파**: 게이트웨이는 다운스트림의 상태코드·본문을 그대로 전달한다(`forward.util`). 서비스는 의미 있는 4xx/5xx + JSON 본문을 돌려줄 것.

## 3. 권한 — 2단계 접근통제

| 층 | 어디서 | 내용 |
|---|---|---|
| 라우트 권한 | 게이트웨이 `@Roles` | "누가 이 API를 호출?" (예: 생성은 owner/admin) |
| 행(row) 권한 | 각 서비스 | "어떤 행을 보나?" — 아래 정책 |

행 스코프 정책(언어 중립 의사코드 — TS면 `@app/common`의 `scopeByRole` 재사용):

```text
isAdmin = role in ("owner", "admin")
if isAdmin:        where = { tenant_id: orgId }                 # 1차 조직 격리만
elif userId:       where = { tenant_id: orgId, created_by: userId }  # 2차 본인 소유
else:              return []                                    # fail-closed
```

> **1차(조직 격리)는 불변식** — 절대 풀지 말 것. `where`에 `undefined/null`을 넣어 조건이 통째로 무시되는 누수를 막는다(명시적 빈 결과 반환).

## 4. 데이터

- **DB-per-service.** 서비스마다 독립 DB. 다른 서비스 DB 직접 조회 ❌ — **ID만 참조**.
- 모든 테이블에 `tenant_id` 컬럼, 모든 쿼리에 그 필터(§3).
- 스키마는 **마이그레이션으로** 관리(런타임 자동 동기화류 금지). **PostgreSQL 권장**(`uuid-ossp`). 다른 DB도 가능하나 운영 일관성을 위해 Postgres 권장.
- 연결은 **`DATABASE_URL` 환경변수**로 외부 주입(코드에 박지 말 것, 12-factor).
- 민감 컬럼은 앱 레벨 암호화([README 역할·권한 §민감 데이터 암호화](../README.md#민감-데이터-암호화-필드-레벨)), 카드 등 결제정보는 **PSP에 위임**하고 참조만 저장(PCI).

## 5. 관측성 (로그)

- **stdout에 JSON 로그** (한 줄 = 한 이벤트). Promtail이 컨테이너 로그를 언어 무관하게 수집한다.
- **correlation-id**: `x-correlation-id` 헤더가 오면 그대로 잇고, 없으면 발급해 응답·다운스트림에 전파.
- 권장 필드: `level`, `time`, `service`, `req.id`(=correlation), `msg`. **토큰·비밀번호 등 민감정보는 마스킹.**
- Grafana 조회 라벨: `service`(=compose 서비스명), `container`. 예: `{service="<name>"}`.

## 6. 패키징 & 연결

- **자체 Dockerfile + 의존성**으로 컨테이너화.
- **`GET /health`** → `{ "status": "ok", "service": "<name>" }`.
- 연결 방식(거리에 따라):
  - **같은 호스트**: `docker-compose.yml`에 추가 + 공유 네트워크 `msa-chassis-net` → 서비스명 DNS(`identity:50051`)로 통신.
  - **멀티 호스트**: **Docker Swarm 오버레이**(서비스명 그대로 통함) 또는 라우팅 가능한 URL.
  - **원격/별도 플랫폼**: 게이트웨이가 그 서비스의 **URL로 프록시**(`XXX_HTTP_URL=https://...`), 인증은 §1의 원격 옵션.
- **게이트웨이 배선**: 프록시 컨트롤러 1개 + `*_HTTP_URL` 환경변수 추가(외부 진입은 게이트웨이 단일 창구).

## 7. 포트 규약

- **외부 노출은 게이트웨이(8080)만.** 도메인 서비스의 내부 HTTP/gRPC 포트는 외부에 열지 않는다(디버그용 호스트 포트 `808x`는 선택).

---

## 부록 — 최소 구현 (언어 무관)

새 플랫폼 서비스가 갖춰야 할 최소치:

1. 신원 헤더(`x-org-id`/`x-user-id`/`x-user-role`) 파싱, 없으면 거부
2. `GET /health`
3. 도메인 엔드포인트 1쌍: **목록**(§3 스코프 적용) + **생성**(테넌트/생성자 주입)
4. JSON 로그 + correlation-id 전파
5. (내부 호출이 필요하면) `libs/contracts/*.proto`로 gRPC 클라이언트 생성

> 참고 구현(NestJS): `apps/core`, `apps/billing` — 이 규격을 그대로 구현한 두 도메인 서비스.
