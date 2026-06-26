# 아키텍처 설계서 — fullstack-chassis

> 버전 0.5 · 갱신일 2026-06-26
> 재사용 가능한 **풀스택/MSA 뼈대**의 아키텍처 설계. 운영 기반(인증·gRPC·DB-per-service·관측성·배포)은 실사용 수준, **도메인 기능은 최소** — 포크해서 제품의 도메인만 채운다.
> 짝 문서: 기술 전체 지도·로드맵은 [msa-stack-map.md](msa-stack-map.md). (이 문서는 뼈대를 만드는 우리 기준의 비공유 설계서다.)

---

## 1. 개요

특정 제품이 아니라 **어떤 제품이든 그 위에 올릴 수 있는 백엔드 뼈대**다. 이커머스·SaaS·내부 업무툴 등 무엇이든 포크해서 중심 도메인만 갈아끼운다.

- **코어(재사용)**: API 게이트웨이·인증/테넌시·gRPC·DB-per-service·구조화 로깅·배포(Compose/Swarm). 이벤트(Kafka)·사가·분산추적은 필요해질 때 도입(나중). 쿠버네티스 미사용.
- **도메인은 최소**: 각 서비스는 최소 CRUD 예시만. 여기에 제품 도메인을 붙인다.
- **서비스 세 종류로 사고한다**:
  - **플랫폼 코어(identity)** — 인증·테넌시. 거의 안 바뀌고 모두가 의존. 그대로 재사용.
  - **도메인 코어(core)** — 제품의 중심 도메인이 들어가는 자리. 포크 시 **항상 갈아끼운다**(샘플 리소스 `item`).
  - **분리형 capability(billing 예시)** — 결제처럼 경계가 뚜렷한 기능은 별도 서비스로. 필요 없으면 떼어낸다.

> 이커머스로 포크하면 `core`가 상품/카탈로그가 되고, 주문이 커지면 `order`를 **core에서 떼어내** 별도 서비스로 승격한다. 이는 한 예시일 뿐 — 메커니즘은 도메인에 무관하다.

---

## 2. 아키텍처 원칙

1. **각 서비스는 자기 데이터만 소유.** 다른 서비스 DB 직접 조회 ❌, ID만 참조.
2. **서비스는 계약(API/proto)으로만 소통.** 내부 구현을 바꿔도 계약은 유지. (언어 중립 합류 규격: [../backend/docs/service-contract.md](../backend/docs/service-contract.md))
3. **모든 데이터는 테넌트로 격리.** 모든 테이블 `tenantId(=orgId)`. 행 단위 접근은 `scopeByRole`로.
4. **진짜 멀티 서비스.** 모듈러 모놀리스가 아니라 독립 배포·독립 DB·독립 이미지.
5. **god-service 금지.** `core`는 시작점일 뿐, 명확히 분리되는 두 번째 도메인이 생기면 core에 쌓지 말고 **밖으로 떼어낸다**(billing이 그 예시).
6. **가벼운 헥사고날.** 외부 의존(PSP·DB 등)은 seam(인터페이스) 뒤로 — 교체·확장을 쉽게.
7. **이식성(12-factor).** 설정 외부화·stateless → 로컬→프로덕션 승격이 "값(env)만 바꾸기"가 되게.

---

## 3. 전체 시스템 구조

```
                       [클라이언트] ─ Bearer JWT
                             │  (외부엔 gateway만 노출)
                     ┌────── gateway ──────┐  JWT 검증 → 신원(orgId/userId/role) 헤더 주입 → 전달
               HTTP ▼        ▼            ▼ HTTP
             identity       core        billing        ← 무상태·독립 이미지
                  ▲          └─── gRPC ────┘   (core·billing이 생성 시 identity로 사용자 검증)
             identity-db    core-db     billing-db      ← 서비스마다 독립 DB

   [모든 컨테이너 로그] → promtail → loki → grafana (correlation-id로 요청 추적)
```

| 종류 | 서비스 | 책임 | 포크 시 |
|---|---|---|---|
| 플랫폼 코어 | identity | 인증·테넌시·역할. gRPC로 사용자 조회 제공 | 거의 그대로 |
| 도메인 코어 | core | 제품의 중심 도메인(샘플 `item`) | **항상 갈아끼움** |
| 분리형 capability | billing | 구독·결제(PSP 위임) | 두거나 떼어냄 |

---

## 4. 플랫폼 코어 — identity
- **Tenancy**: 조직 = 테넌트, 한 사용자 = 한 조직(`email` 전역 unique).
- **Identity/Auth**: 가입·로그인·JWT(payload `{ sub, orgId, email, role }`, HS256). `JWT_SECRET`은 운영에서 미설정/기본값이면 **부팅 거부(fail-closed)**.
- **권한(인가) 3단계 seam** — 사용법·커스터마이즈는 공유 문서 [../backend/README.md](../backend/README.md) "역할·권한" 절:
  - 라우트 권한 `@Roles`(누가 이 API를) · 행 스코프 `scopeByRole`(어떤 데이터를) · 역할 부여 `canAssignRole`(권한상승 방지).
- **gRPC 노출은 최소**: `GetUser(id) → {id,email,orgId}`만. 비밀번호·역할 등은 흘리지 않는다.

```
organizations  id, name ...                 -- = 테넌트
users          id, orgId, email, passwordHash(bcrypt), role
→ JWT: { sub:userId, orgId, email, role }
```

## 5. 도메인 코어 — core ★ 갈아끼우는 자리
제품의 중심 도메인이 들어가는 곳. 뼈대엔 샘플 리소스 `item`만 있다.
- **샘플 `item`**: tenantId 격리 · 생성 시 identity로 생성자 검증(gRPC, 타임아웃 포함) · 목록은 `scopeByRole`로 2단계 접근통제.
- 포크하면 `item`을 제품 도메인으로 교체(엔티티·DTO·라우트·게이트웨이 프록시). 패턴은 그대로 따른다.
- **두 번째 도메인이 커지면 분리**: 같은 서비스에 쌓지 말고 새 서비스로 승격(아래 §7).

## 6. 분리형 capability — billing (예시)
결제처럼 **경계가 뚜렷하고 독립 변경·확장되는** 기능을 별도 서비스로 두는 본보기.
- 구독·결제 기록. 카드 처리는 **PSP 어댑터(seam)** 에 위임 — 카드 데이터는 우리 코드/DB에 없음(PCI).
- 결제는 **pending 먼저 기록 → charge → 결과 update**(유실 결제 방지). 다중 인스턴스 시 멱등키 seam.
- 필요 없는 제품은 통째로 떼어내면 된다.

## 7. 서비스 추가/분리 패턴
새 도메인 서비스를 붙이는 정형 절차(= core/billing이 따른 것):
1. 엔티티(+ `tenantId`·`createdBy`) → 마이그레이션(`CREATE EXTENSION uuid-ossp` 수동 추가)
2. 서비스 로직: 목록은 `scopeByRole`, 생성은 identity로 사용자 검증(gRPC)
3. 컨트롤러: 신원은 헤더(`x-org-id/x-user-id/x-user-role`)로 받음
4. 게이트웨이 프록시 + `@Roles`로 라우트 권한
5. compose에 서비스·DB 추가(주소는 env 파라미터)
- **다른 언어/플랫폼(Python·Go 등)** 서비스도 같은 계약으로 합류 → [../backend/docs/service-contract.md](../backend/docs/service-contract.md). 뼈대의 경계는 NestJS가 아니라 이 계약이다.

---

## 8. 데이터 전략 — "DB 분리의 두 축"

둘 다 실제로 분리한다.

| | 도메인(서비스)별 | 테넌트(조직)별 |
|---|---|---|
| 기준 | "누가 이 테이블 주인" | "조직 데이터 격리" |
| 방식 | **DB-per-service (서비스마다 독립 Postgres)** | `tenantId` 컬럼 격리 + `scopeByRole` |
| 비고 | 서비스 간 외래키 ❌, ID만 참조 | RLS는 선택, 우선 컬럼 필터 |

> 멀티테넌시 격리 강화(RLS/스키마분리)는 추후. 초기엔 `tenantId` + 쿼리 필터로 단순 시작.

## 9. 확장 & 배포 (요약)
설정을 외부화(env)해서 **코드 변경 없이** 규모를 키운다. 상세·명령은 [../backend/docs/deployment.md](../backend/docs/deployment.md) "성장 경로".
```
①  단일 서버              : 전부 한 대 (docker compose)
②  서비스서버 1 + DB 분리  : DB는 별도 서버/관리형 — env(*_DB_HOST)로 가리킴, 앱은 compose 그대로
③  멀티서버 + 스케일아웃   : Docker Swarm — 바쁜 서비스만 replicas 증설, overlay VIP가 자동 분산
```
- 서비스가 **무상태 + 이름 기반 호출**이라, 어느 서비스든 replicas만 늘리면 gateway 코드 변경 없이 분산된다(특정 도메인에 무관).
- stateful(DB)은 orchestrator 밖(별도 서버/관리형) 권장. ([../backend/docker-stack.yml](../backend/docker-stack.yml) 예시)

## 10. 기술 스택 & 레포 구조

상세·버전별 적용은 [msa-stack-map.md](msa-stack-map.md). 요약:
- 백엔드 **NestJS(TS)** · 서비스 간 **gRPC** · 비동기 **Kafka(나중)**
- DB **PostgreSQL(서비스마다 1개)** · ORM **TypeORM** · 마이그레이션 관리
- 인증 **JWT** · 보안 1급(rate limit·CORS·helmet·RBAC·로그 마스킹·필드 암호화 seam)
- 컨테이너 **Docker/Compose** · 멀티 서버 확장 시 **Docker Swarm** · 프로덕션 DB는 관리형 권장 (쿠버네티스 미사용)
- 관측성 **구조화 로그+correlation ID** → Loki/Grafana → (나중) OpenTelemetry/Prometheus
- 프론트 **React(Vite)** — 독립 두 앱(web 홈페이지 · admin 관리자 콘솔)

```
fullstack-chassis/
├─ backend/
│  ├─ apps/  gateway · identity · core · billing
│  ├─ libs/  contracts(gRPC proto·계약) · common(로깅·access·crypto·secrets·grpc)
│  ├─ observability/  Loki · Promtail · Grafana
│  ├─ docker-compose.yml · docker-compose.db.yml · docker-stack.yml(Swarm)
│  └─ docs/  deployment.md · service-contract.md · openapi.*
├─ frontend/  web(:3000) · admin(:3001)   # 독립 두 앱
└─ docs/  architecture.md · msa-stack-map.md   # 프로젝트 자체 설계(비공유)
```
> **처음부터 독립 서비스로 분리**. 각자 Dockerfile(APP 인자)·독립 DB. 멀티 서버 확장은 Swarm.

## 11. 우선순위 로드맵

```
✅ 코어   서비스(identity·core·billing) + gateway + JWT 인증·전파 + gRPC + DB-per-service
✅ 운영   마이그레이션 · 보안(rate limit·CORS·helmet·RBAC·로그 마스킹·JWT fail-closed·권한상승 차단)
         · 관측성(Loki/Grafana) · 테스트(단위) · CI/CD(self-hosted) · 배포 가이드(단일~Swarm)
✅ 회복탄력성  gRPC 타임아웃 · 결제 pending-first · 필드 암호화 seam · PSP seam

🔜 남은 코어   TLS(리버스 프록시) · 감사 로그 · 통합 테스트 · (멀티 인스턴스 시) 멱등키·전역 rate limit
🔮 나중       이벤트(Kafka) · 사가 · 분산추적 · 메트릭 · 캐싱 · AI 레이어
```
상세는 [msa-stack-map.md](msa-stack-map.md). 쿠버네티스 미사용(Compose/Swarm 기반).
