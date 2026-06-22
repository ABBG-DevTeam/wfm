# msa-chassis

재사용 가능한 **마이크로서비스(MSA) 뼈대**. 인증·게이트웨이·서비스 간 통신(gRPC)·서비스별 DB·구조화 로깅·중앙 로그 수집이 갖춰진 기반 위에, 도메인 서비스만 얹어 제품을 만든다. **Docker Compose**로 실행한다.

> 새 제품을 시작하려면 [이 뼈대로 새 프로젝트 시작하기](#이-뼈대로-새-프로젝트-시작하기)를 참고. 서비스 추가·확장 규격은 [docs/service-contract.md](docs/service-contract.md).

---

## 구성

```
                   [클라이언트] ─ Bearer JWT
                         │  (외부엔 gateway만 노출)
                 ┌────── gateway ──────┐  JWT 검증 → 신원 주입 → 전달 · correlation-id 전파
           HTTP ▼        ▼            ▼ HTTP
         identity       core        billing
              ▲          └─── gRPC ────┘   (core·billing이 생성 시 identity로 사용자 검증)
         identity-db    core-db     billing-db     ← 서비스마다 독립 DB

   [모든 컨테이너 로그] → promtail → loki → grafana (중앙 로그 검색)
```

- **gateway** — 단일 진입점. JWT 검증 후 토큰의 신원(orgId/userId/role)을 헤더로 주입.
- **identity** — 인증·테넌시(조직=테넌트). 다른 서비스에 gRPC로 사용자 조회 제공(플랫폼 코어).
- **core** — 도메인 코어. 제품의 중심 도메인이 들어가는 자리(샘플 리소스 `item`). 생성 시 identity를 gRPC로 검증. 포크 시 여기를 갈아끼운다.
- **billing** — 거래 축(구독·결제). identity를 gRPC로 검증, 카드는 PSP에 위임(참조만 저장).
- 서비스 합류 규격(다른 서비스·플랫폼 추가): [docs/service-contract.md](docs/service-contract.md) · 배포·운영: [docs/deployment.md](docs/deployment.md)

---

## 사전 준비물

| 도구 | 용도 | 설치 |
|---|---|---|
| Node.js 20+ | 빌드 | — |
| Docker + Compose | 실행 | Docker Desktop |

---

## 빠른 시작 (Docker Compose)

DB는 앱과 분리돼 있다(`docker-compose.db.yml`). 공유 네트워크로 연결하므로 순서가 있다:

```bash
npm install
docker network create msa-chassis-net 2>/dev/null || true   # 공유 네트워크 (한 번만)
docker compose -f docker-compose.db.yml up -d                # ① DB 먼저
docker compose up --build -d                                 # ② 앱 + 관측성
curl localhost:8085/health                                   # 게이트웨이 확인
```

| 서비스 | 주소 |
|---|---|
| Gateway (API 진입점) | http://localhost:8085 |
| Swagger UI (API 테스트) | http://localhost:8085/api |
| Grafana (로그 검색) | http://localhost:3300 |
| identity / core / billing (직접·디버그) | :8081 / :8082 / :8083 |

> 백엔드는 **8080**부터 사용한다(프론트엔드가 보통 3000을 점유하므로). 포트는 `.env`로 바꿀 수 있다 — [.env.example](.env.example) 참고.

종료: `docker compose down` (DB까지: `docker compose -f docker-compose.db.yml down` · 데이터 삭제는 `-v` 추가)

---

## 멀티 서버 배포

단일 서버면 위 Compose로 충분하다. 여러 서버로 확장 시 **Docker Swarm**을 쓴다(쿠버네티스 미사용). 단일/멀티 서버 배포·HTTPS·프로덕션 체크리스트는 **[docs/deployment.md](docs/deployment.md)** 참고.

---

## 테스트

```bash
npm test     # Jest 단위 테스트 (인증·RBAC 등 핵심 로직)
```

---

## CI/CD (GitHub Actions)

`.github/workflows/ci-cd.yml` — **PR/푸시 시 테스트, `main` 푸시 시 배포**.

- **CI**(테스트·빌드): GitHub 클라우드 러너.
- **CD**(배포): **셀프호스티드 러너**가 서버에서 `docker compose up -d --build` 실행.

방화벽이 인바운드를 제한해도(허용 IP만 열려 있어도) 셀프호스티드 러너는 **서버→GitHub outbound**로 작업을 받아오므로 포트를 열 필요가 없다. (Jenkins 불필요)

**서버 러너 설치 + 비밀값 관리**는 [docs/deployment.md](docs/deployment.md) §4 참고. (러너를 systemd 서비스로 설치하고, 비밀값은 서버의 `~/msa-chassis.env`에 직접 두면 `main` 푸시 시 자동 배포)

> 셀프호스티드 러너는 **비공개 저장소에서만** 사용한다(공개 저장소는 보안 위험).

---

## API 명세서

코드의 데코레이터에서 OpenAPI 문서가 자동 생성된다.

- **테스트(브라우저)**: http://localhost:8085/api (Swagger UI)
- **스펙 내보내기 (프론트/외부 공유용)**: 게이트웨이가 떠 있는 상태에서
  ```bash
  npm run openapi      # → docs/openapi.yaml, docs/openapi.json 갱신
  ```
  기능을 추가하면 데코레이터만 달고 이 명령으로 명세를 최신화한다.

---

## 데이터베이스 마이그레이션

스키마는 `synchronize`가 아니라 **마이그레이션으로 관리**한다(데이터 손실 방지). 앱 부팅 시 미적용 마이그레이션이 **순서대로 자동 적용**된다(`migrationsRun`).

엔티티(`apps/<svc>/src/entities/*`)를 바꾼 뒤:

```bash
# DB가 떠 있는 상태에서 마이그레이션 생성 (서비스별)
npm run mig:gen:identity      # 또는  mig:gen:core · mig:gen:billing
```
1. 생성된 `apps/<svc>/src/migrations/<timestamp>-*.ts` 내용 검토
2. `apps/<svc>/src/migrations/index.ts` 배럴에 새 클래스 추가 (런타임이 이 배열을 사용)
3. 적용은 앱 재기동 시 자동 — 또는 수동: `npm run mig:run:identity`

되돌리기(직전 1개): `npm run mig:revert:identity`

> - 운영에 적용된 마이그레이션은 **수정하지 않는다** — 변경은 항상 새 마이그레이션으로.
> - 운영 DB엔 1→N 전부 순서대로 자동 적용된다(골라 적용 아님). 로컬 개발 중 누적된 마이그레이션은 운영 전에 정리(squash)한다.

---

## 역할·권한 (RBAC)

사용자는 조직 내 역할을 갖는다: `owner`(가입 시 첫 사용자) · `admin` · `member`. 역할은 JWT에 실려 게이트웨이에서 인가된다.

| 작업 | 필요 역할 |
|---|---|
| 멤버 추가 (`POST /members`) | owner · admin |
| 아이템 생성 (`POST /items`) | owner · admin |
| 구독·결제 생성 (`POST /billing/*`) | owner · admin |
| 조회 (`GET /items` · `/billing/*`) | 인증된 누구나 (member는 본인 생성분만) |

라우트에 `@Roles('owner', 'admin')`를 붙이면 `RolesGuard`가 토큰의 역할과 대조해 막는다.

### 행(row) 단위 접근통제

`@Roles`가 "누가 이 API를 부를 수 있나"를 막는다면, 목록·조회가 **"어떤 행(데이터)을 보나"는 `@app/common`의 `scopeByRole`** 로 결정한다.

- **1차 — 조직 격리(불변식)**: 항상 자기 조직(`tenantId`) 데이터만. 절대 풀지 말 것.
- **2차 — 역할 스코프**: `owner`/`admin`은 조직 전체, 그 외는 본인 소유(`createdBy`)만. **fail-closed**(스코프를 못 정하면 빈 결과).

```ts
// 도메인 서비스의 목록 조회 — 이 한 줄로 2단계 보안이 적용된다
const where = scopeByRole({ orgId, role, userId });
if (!where) return [];                 // 접근 불가 → 빈 결과
return this.repo.find({ where });
```

> **포크 시 권한 커스터마이즈는 세 곳만 고친다** — 라우트 권한은 `@Roles`, 행 스코프는 `scopeByRole`, 멤버 생성 시 역할 부여 규칙(권한상승 방지)은 `canAssignRole`. 리소스별 역할·ABAC 같은 복잡한 정책이 필요해지면 이 seam 위에 얹는다.

### 민감 데이터 암호화 (필드 레벨)

주민번호·결제정보·외부 API 토큰처럼 **고민감 컬럼**은 DB에 암호화해 저장할 수 있다. `@app/common`의 `encryptedColumn()`(AES-256-GCM)을 엔티티에 붙이면 끝 — 기본 뼈대엔 적용된 컬럼이 없고(불필요), 필요한 제품에서만 켠다:

```ts
import { encryptedColumn } from '@app/common';

@Column({ type: 'text', transformer: encryptedColumn() })
ssn: string;
```

- 키: env `FIELD_ENCRYPTION_KEY` (32바이트 hex — `openssl rand -hex 32`). 미설정이면 **에러로 막힘**(평문 저장 안 함, fail-closed).
- IV가 매번 랜덤이라 **값으로 `WHERE` 검색 불가** — 조회 키(이메일 등)엔 쓰지 말고 표시·보관용 데이터에만.
- **비밀번호는 암호화가 아니라 bcrypt 해시**(이미 적용). 암호화 대상이 아니다.
- DB 전체 보호(at-rest)는 앱이 아니라 **관리형 DB 암호화 / 암호화 볼륨**으로 — [docs/deployment.md](docs/deployment.md) 체크리스트 참고.

---

## 관측성 (로그)

모든 서비스 로그는 **구조화 JSON + correlation ID**로 남고, Loki에 모여 Grafana에서 검색된다.

1. http://localhost:3300 → **Explore** → 데이터소스 **Loki**
2. 쿼리 예시:
   - `{service="gateway"}` — 게이트웨이 로그
   - `{service=~"gateway|core"} |= "<correlation-id>"` — 한 요청을 서비스 넘나들며 추적

---

## 프로젝트 구조

```
msa-chassis/
├─ apps/
│  ├─ gateway/      # API 게이트웨이 (JWT 검증·라우팅·OpenAPI)
│  ├─ identity/     # 인증·테넌시 (HTTP + gRPC 서버)
│  ├─ core/         # 도메인 코어 - 제품의 중심 도메인 자리 (gRPC 클라이언트)
│  └─ billing/      # 거래 축 - 구독·결제 (gRPC 클라이언트 + PSP 어댑터)
├─ libs/
│  ├─ common/       # 로깅·correlation ID · 접근정책(scopeByRole·canAssignRole) · 암호화 · JWT 가드 · gRPC 헬퍼
│  └─ contracts/    # gRPC proto + 서비스 간 계약
├─ observability/   # Loki / Promtail / Grafana 설정
├─ scripts/         # rename-project.sh · gen-openapi.js · backup/restore-db.sh
├─ docs/            # 배포 가이드·서비스 합류 규격·OpenAPI 스펙
├─ docker-compose.yml      # 앱 서비스 + 관측성
├─ docker-compose.db.yml   # 데이터베이스(앱과 분리, 볼륨·계정)
├─ docker-stack.yml        # (멀티서버) Docker Swarm 스택 예시 — replicas·placement·overlay
└─ Dockerfile              # APP 인자로 서비스별 이미지 빌드
```

---

## 이 뼈대로 새 프로젝트 시작하기

이름을 한 번에 전부 바꿔준다 (package.json·compose·docs):

```bash
scripts/rename-project.sh myshop      # msa-chassis → myshop 으로 전체 치환
```
이후 스크립트가 안내하는 대로 폴더명 변경·이미지 재빌드를 하면 끝.
도메인 서비스(`apps/*`)와 그 계약(proto)·DB만 갈아끼우면 다른 제품이 된다 — 게이트웨이·인증·gRPC·관측성은 그대로 재사용.

> **다른 언어/플랫폼(Python·Go·Java 등) 서비스를 붙이려면** → [docs/service-contract.md](docs/service-contract.md) — 언어 중립 합류 규격(신원 헤더·통신·권한·로그·연결). 뼈대의 경계는 NestJS가 아니라 이 계약이다.
