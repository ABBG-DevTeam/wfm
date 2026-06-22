# wfm-platform

건설현장 **안전관리 관리자** 플랫폼. `fullstack-chassis` 뼈대를 포크해 안전관리 도메인을 채운 제품.

```
wfm-platform/
├─ backend/    # NestJS 3서비스: gateway(진입점) · identity(인증·테넌시) · core(안전관리 도메인) + 관측성
├─ frontend/   # 독립 두 앱: web(홈페이지) · admin(관리자 콘솔)
└─ .github/    # CI/CD (백엔드 test → 배포)
```

## 무엇을 관리하는가

| 영역 | 내용 |
|---|---|
| **마스터** | 협력사(원도급·하수급) · 현장 · 현장별 참여 협력사 · 근로자(직종·소속) |
| **활동** | 출역(일괄 등록) · 안전점검+지적사항 · 안전교육+이수자 · 아차사고 |
| **집계** | 현장 위험도 스코어(5단계 경보) · 협력사 안전등급(A~E) · 개인 감점 순위 · 위험요인 분류별 요약 · 직종별 출역 |
| **파일** | 점검사진 · 아차사고사진 · 안전서류 첨부 (S3 presigned — 파일이 서버를 거치지 않음) |

전체 33개 라우트. 상세는 Swagger(`http://localhost:8085/api`)와 [ENDPOINTS.md](ENDPOINTS.md).

### 위험도 산식
`apps/core/src/domain/dashboard/scoring.ts`에 순수 함수로 격리돼 있다 — 발주사와 배점을 협의할 때 이 파일만 본다.

```
현장 위험도(0~100, 높을수록 위험) = 미조치 지적 감점 + 아차사고 감점 + 교육 미이수율 × 0.3
  경보 5단계: 0~19 안전 · 20~39 관심 · 40~59 주의 · 60~79 경계 · 80~100 심각

협력사 안전점수(0~100, 높을수록 안전) = 100 − 지적 감점 − 아차사고 감점 − 교육 미이수율 × 0.2
  등급: A(90+) · B(80+) · C(70+) · D(60+) · E

감점 배점(penalty.ts): 지적 경미 3 / 중대 8 / 치명 15 · 아차사고 low 2 / medium 5 / high 10 / critical 20
```

---

## 실행

### 백엔드 (`backend/`)
```bash
cd backend
docker network create wfm-net 2>/dev/null || true
docker compose -f docker-compose.db.yml up -d   # Postgres × 2 + Redis
docker compose up -d --build                    # 서비스 + 관측성
```
- API 진입점: http://localhost:8085/api/v1 · Swagger: `/api` · Grafana: http://localhost:3300

### 프론트엔드 (`frontend/` — 독립 두 앱)
```bash
cd frontend/web   && npm install && npm run dev   # 홈페이지 http://localhost:3009
cd frontend/admin && npm install && npm run dev   # 관리자 http://localhost:3010
```
- 둘은 완전 독립(별도 빌드·테마·배포). 상세: [frontend/README.md](frontend/README.md)

---

## 프론트엔드가 알아야 할 3가지

**1. 응답은 항상 같은 봉투다.** 성공·실패 구분 없이:
```json
{ "code": "SUCCESS", "message": "성공했습니다.", "statusCode": 200, "payload": { } }
```
**분기는 `code`로 한다.** `message`는 사용자에게 보여줄 문장일 뿐이라 언제든 바뀐다.

**2. 다국어는 헤더로 전환한다.** `x-lang: en` 또는 `Accept-Language: en` → `message`가 영문. 기본 `ko`.

**3. 파일은 서버를 거치지 않는다.** `GET /files/upload-url` → 받은 URL로 **직접 PUT** → `POST /attachments`로 확정.

---

## 아키텍처 요약

```
                      [클라이언트] ─ Bearer JWT
                            │  (외부엔 gateway만 노출)
                    ┌────── gateway ──────┐   JWT 검증 → 신원 헤더 주입 → 전달
              HTTP ▼                      ▼ HTTP        + 응답 봉투 + i18n 번역 + rate limit
            identity ◄───── gRPC ─────── core           ← 무상태·독립 이미지
                 ▲       (사용자 검증)      ▲
            identity-db                 core-db  ──  redis (rate limit · 대시보드 캐시)

  [모든 컨테이너 로그] → promtail → loki → grafana (x-correlation-id로 요청 추적)
```

- **gateway** — 외부 API 표면. 인증·RBAC·응답 규격·번역을 여기서 끝낸다.
- **identity** — 조직(테넌트)·사용자·로그인. 다른 서비스에 gRPC로 사용자 검증만 제공.
- **core** — 안전관리 도메인 전체. 모듈은 `apps/core/src/domain/` 아래에 모여 있다.
- **결제(billing)는 없다** — 이 제품에 불필요해서 뼈대에서 떼어냈다.

### 포크해서 다른 제품 만들 때 갈아끼우는 곳
```
apps/core/src/domain/      ★ 도메인 모듈 (통째로 교체)
apps/core/src/entities/    ★ 도메인 엔티티
apps/gateway/src/*.proxy.controller.ts · domain.dto.ts   ★ 외부 API 표면
libs/contracts/src/domain-codes.ts                        ★ 공유 열거값
libs/common/src/i18n/response-code.ts + i18n/*/response.json  ★ 에러 코드·번역

# 그대로 재사용 (건드리지 않음)
apps/identity/ · apps/gateway/{jwt-auth,roles}.guard.ts · libs/common/{access,logger,secrets,response,http-exception.filter,redis,storage}
```

---

## 문서

**공유용(backend/·frontend/ 안 — 포크 시 함께 가는 문서)**
- 백엔드 상세: [backend/README.md](backend/README.md) · 프론트엔드: [frontend/README.md](frontend/README.md)
- 서비스 합류 규격(다른 서비스·플랫폼 추가): [backend/docs/service-contract.md](backend/docs/service-contract.md)
- 배포·운영: [backend/docs/deployment.md](backend/docs/deployment.md)
- API 스펙: [backend/docs/openapi.yaml](backend/docs/openapi.yaml) (`npm run openapi`로 재생성)

**프로젝트 자체 문서**
- 로컬 확인용 링크·curl 모음: [ENDPOINTS.md](ENDPOINTS.md)
- 아키텍처(도메인 설계): [docs/architecture.md](docs/architecture.md)
- 기술 지도/로드맵: [docs/msa-stack-map.md](docs/msa-stack-map.md)
- 작업 지침(Claude·사람): [CLAUDE.md](CLAUDE.md)
