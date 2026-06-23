# 기존 가디언(wfm.ai.kr) 분석 — 국/영문 재구축 기준

> 수집일 2026-07-27 · 수집 방법: 로그인 세션으로 화면 HTML을 GET만 수집 후 정적 분석 (등록·수정 요청 없음)
> 원본 HTML은 저장소에 넣지 않았다(실 고객사 데이터 포함). 문구만 [translation-strings.csv](translation-strings.csv)로 추출.

## 0. 한 줄 요약

가디언은 **Spring Boot + Thymeleaf 서버렌더** 시스템이고, **진입점이 두 개**다.
화면 **28개 · 번역 대상 국문 문구 674개**를 확보했다. 우리 백엔드와 도메인이 대부분 겹치지만
**빠진 도메인이 7개** 있다(§4).

---

## 1. 시스템 구성

| 구분 | 경로 | 정체 | 대응 프로젝트 |
|---|---|---|---|
| **기술인 앱** | `/front/login` · `/register` · `/findid` · `/findpw` | **모바일 PWA** (manifest + "앱으로 설치"). 로그인은 `/engineer/loginProcess` | `frontend/web` |
| **웹 관리** | `/admin/*` | 역할 분기되는 단일 앱. 원도급·하수급·관리자가 같은 URL을 쓰고 메뉴만 달라진다 | `frontend/admin` |

**역할 3종** (HTML에 노출된 Spring Security 표현식에서 확인)
`ROLE_ABOVE`(원도급사) · `ROLE_UNDER`(하수급사) · 관리자 — 예: `/admin/engineerdashboard`가
역할에 따라 `/above/...` · `/under/...` · `/admin/...`으로 갈린다.

> ⚠️ **브랜드가 두 개다.** 웹은 "GUARDIAN Fieldmaster", 기술인 앱 약관·안내문은 "트로이스세이프티".
> 국/영문 작업 전에 어느 이름으로 통일할지 확정해야 한다(문구 674개 중 상당수에 박혀 있다).

---

## 2. 화면 인벤토리 (28개)

### 기술인 모바일 PWA — `frontend/web` 대응 (4)
| 화면 | 주요 기능 |
|---|---|
| `front/login` | 아이디·비밀번호 로그인, 앱 설치 안내(PWA) |
| `register` | 약관 3종 동의 → 회원정보(국적·성별·아이디 중복확인·비밀번호 규칙·SMS 인증·생년월일) → 추가정보(소속·직무·직위·혈액형·주소·프로필사진·외국인 체류정보) |
| `findid` | 휴대폰 SMS 본인인증 → 아이디 조회 |
| `findpw` | 아이디+휴대폰 인증 → 비밀번호 재설정(보안 규칙 3종 안내) |

### 역할별 대시보드 — 제품의 핵심 (3)
| 화면 | 내용 |
|---|---|
| `admin/dashboard` | **원도급사**: 현장/라인 선택, 총 근로자·관리자·기술인 출역현황, 건설기계 투입현황, 하수급사별 투입장비, 무재해 일수(목표/현재/달성률), 사건·사고 현황(고위험/일반/생활), 법규·규정 위반(1~3급), 기타 위반(계도/권고/기타), 실시간 위험 경보, 하수급사 가·감점 순위, 보건관리, 산업안전보건위원회 개최, 월간 안전활동 우수/불합리 집계 |
| `admin/underdashboard` | **하수급사**: 위 항목의 자사 범위 버전 |
| `admin/engineerdashboard` | **기술인 개인**: 기본·경력·보건(검진)정보, 법적·필수 제출서류 현황 + 검토 필요 서류, 불합리 상세 요약 차트, 분기별 사건·사고/법규위반/기타위반(점수·건수), 실시간 위험 경보(현재분기), 개인 안전보건 성과·불합리 누적(연간 5개년), **최종 진단 등급**, 소속사 내 등급 순위·추이 |

### 마스터 관리 (7)
| 화면 | 데이터 필드 |
|---|---|
| `admin/field` | 현장코드, 현장명, 시작일, 종료일, **발주처**, 도급사 |
| `admin/abovecontractor` (+`/insert`) | 아이디, 사업자등록번호, 업체명, 담당자, 연락처, 이메일, 주소, 사업자등록증, 슬로건, **무재해 일수 목표**, 사건·사고 Target, 법률·규정 Target |
| `admin/undercontractor` (+`/insert`) | 위와 동일 |
| `admin/engineer` | 직무, 직위, 소속, 성명, 생년월일, 연락처, 마지막 현장명, 근무상태, **최종 진단 등급**, 제출서류 |

### 활동 관리 (5)
| 화면 | 내용 |
|---|---|
| `admin/aboveattendance` | 분기별 출역 — **구분/외국인/고령자/남자/여자/기타/신규/합계** |
| `admin/diagnostic?pointField=deducted` | **감점 진단 1,115건** — 구분, 현장명, 업체명, 기술인, 생년월일/사업자번호, 가점, 감점, **승인상태**, 적발일시, 등록일 (엑셀다운로드) |
| `admin/diagnostic?pointField=increase` | **가점 진단 654건** — 동일 구조 |
| `admin/diagnostic/insert` | 원도급사, 현장명, **라인**, 구분, 적발일시, 업체명/이름, 생년월일/사업자번호, 분류, 항목, 건수, 총점수 |
| `admin/committee/update` | 산업안전보건위원회 — 분기별 위원 참석률(%), 의결 건수, 처리 건수, 이행률(%) |

### 평가 설정 (2)
`admin/evaluation` (평가명, 항목 개수) · `admin/evaluation/insert` (진단명, 문항 수, 분류명)
→ **진단 항목이 코드 하드코딩이 아니라 마스터로 관리된다.**

### 콘텐츠·소통 (4)
`admin/undernotice`(+`/insert`: 상단설정·링크·첨부파일) · `admin/engineernotice` ·
`admin/reference`(자료실 — 현장·라인 필터) · `admin/voc`(상태·분류·등록자·소속, 엑셀다운로드)

### 시스템 운영 (3)
`admin/manager`(+`/insert`: 권한등급) · `admin/history`(관리자 접속이력 — 아이디·이름·**IP**)

### 확인 못한 화면
`admin/machine/insert`(건설기계 등록 — 하수급사 권한 전용으로 보임, 관리자 세션으로 302),
`admin/aboveattendance/insert|update`(파라미터 필요), `admin/voc` 상세, 각종 상세·수정 화면.

---

## 3. 우리 백엔드와 매핑되는 것

| 가디언 | wfm-platform 백엔드 | 상태 |
|---|---|---|
| 현장정보 | `sites` | ✅ (라인·발주처 추가 필요) |
| 원도급사·하수급사 | `contractors` (`type: prime\|sub`) | ✅ |
| 기술인 | `workers` | ✅ (국적·직무·근무상태·혈액형·등급 추가 필요) |
| 출역현황 | `attendances` | ✅ (인구통계 구분 추가 필요) |
| 진단관리(감점) | `inspection_findings` (`penaltyPoint`) | ⚠️ 가점·승인상태 없음 |
| 사건·사고 현황 | `near_misses` | ✅ |
| 하수급사 등급 순위 | `GET /dashboard/contractors/ranking` | ✅ |
| 기술인 감점 순위 | `GET /dashboard/workers/penalty-ranking` | ✅ |
| 위험 경보 | `GET /dashboard/sites/risk` (5단계) | ✅ |
| 불합리 항목별 집계 | `GET /dashboard/hazards` | ✅ |
| 제출서류 | `attachments` | ⚠️ 서류 종류·검토상태 없음 |

---

## 4. 백엔드에 **없는** 도메인 7개 (추가 개발 필요)

| # | 도메인 | 가디언 화면 | 규모 |
|---|---|---|---|
| 1 | **가점(안전우수활동)** + 승인 워크플로 | `diagnostic?pointField=increase` (654건) | 중 — `findings`에 `pointType`·`approvalStatus` 추가 |
| 2 | **진단 항목 마스터**(평가관리) | `evaluation`(+insert) | 중 — 분류·항목·배점을 DB로. 지금은 `HAZARD_CATEGORIES` 하드코딩 |
| 3 | **건설기계·장비** | 대시보드 "건설기계 투입 현황", `machine/insert` | 중 — 신규 테이블 |
| 4 | **라인(현장 하위 구역)** | M14 / M16 / P&T5 — 대시보드·진단·자료실 필터 | 소 — `sites` 하위 `lines` |
| 5 | **산업안전보건위원회** | `committee/update` | 소 — 분기별 지표 4개 |
| 6 | **보건관리(건강검진)** | 기술인 대시보드 "보건(검진)상태" | 중 — **건강검진 OCR PRD와 직결** |
| 7 | **콘텐츠**(공지·자료실·VOC) | `undernotice` `engineernotice` `reference` `voc` | 중 — 게시판 3종 + VOC 상태관리 |

추가로 **발주처(orderer)** 개념이 우리 모델에 없다 — 가디언은 현장에 `발주처`와 `도급사`를 따로 둔다.

---

## 5. frontend 분담 제안

```
frontend/web    ← 기술인 모바일 PWA
                  로그인 · 회원가입(3단계) · 아이디/비번 찾기 · 기술인 개인 대시보드
                  → 국/영문 1차 대상. 문구가 가장 많고(회원가입 약관·비밀번호 규칙) 외국인 근로자가 실사용자다.

frontend/admin  ← 웹 관리 콘솔
                  원도급사·하수급사 대시보드 · 마스터 CRUD · 진단관리 · 평가관리 · 콘텐츠 · 시스템운영
```

**`web`을 먼저 하는 게 맞다.** 이유: 기술인 앱은 **외국인 근로자가 직접 쓰는 화면**이라 영문의 실효가
가장 크고(`국적`·`외국인 체류정보` 필드가 이미 있다), 화면 4개로 범위가 닫혀 있어 i18n 구조를
검증하기에 적합하다. 여기서 굳힌 패턴을 admin 24개 화면에 확장한다.

---

## 6. 번역 대상 문구

[translation-strings.csv](translation-strings.csv) — **1,678행 / 고유 국문 674개 / 화면 28개**
컬럼: `screen, type(컬럼·라벨·버튼·선택값·본문·JS알림), ko, en(빈칸)`

성격별 분포와 주의점:
- **UI 라벨**(저장·검색·닫기·수정 등) — 재사용률이 높다. 공통 키로 묶어야 한다.
- **표 컬럼명** — 화면마다 미묘하게 다르다(`생년월일 / 사업자번호` vs `생년월일 / 사업자등록번호`). **원문부터 통일**해야 번역이 깔끔해진다.
- **문장형 안내문** — 비밀번호 규칙·약관 안내 등. 직역하면 안 되고 영어권 관례에 맞춰 다시 써야 한다.
- **JS `alert`/`confirm` 메시지** — 렌더된 HTML에 안 보여서 놓치기 쉽다. 8건 확보했으나 **실제로는 더 많다**(§8).

---

## 7. 용어집 초안 (건설안전 — 직역 금지 항목 중심)

| 국문 | 영문 | 비고 |
|---|---|---|
| 원도급사 | Prime Contractor | General Contractor도 통용 |
| 하수급사 | Subcontractor | |
| 발주처 | Client (Owner) | |
| 기술인 | Technician | 가디언 URL은 `engineer`. 국내 "건설기술인" 기준이면 Construction Technician |
| 출역(현황) | (Daily) Attendance | "Manpower Turnout"도 현장에서 통용 |
| 아차사고 | Near Miss | 고정 용어 |
| 무재해 일 수 | Accident-Free Days | |
| 진단(관리) | Safety Assessment | "Diagnosis"는 의료 뉘앙스라 피함 |
| 가점 / 감점 | Merit / Demerit Points | |
| 적발일시 | Date Identified | "Detection"은 어색 |
| 불합리(항목) | Non-conformity | 안전보건 표준 용어 |
| 계도 / 권고 | Guidance / Recommendation | |
| 위험성평가 | Risk Assessment | 고정 용어 |
| 작업허가서 | Work Permit | 고정 용어 |
| 산업안전보건위원회 | Occupational Safety and Health Committee | 법정 명칭 |
| 이행률 | Implementation Rate | |
| 조공 / 기공 | Helper / Skilled Worker | 직종 등급 |
| 특수건강검진 | Special Health Examination | 법정 명칭 |
| 훅업공사 | Hook-up Work | 반도체 현장 용어 |
| 라인 | Line | M14·M16 등 팹 라인 |

**⚠️ 기술인 진단 등급 5단계는 반드시 표준 용어를 써야 한다.** 가디언의
`불안전한 상태 / 무의식적으로 지키는 안전 / 마지못해 지키는 안전 / 스스로 지키는 안전 / 상호개입의 안전`은
**DuPont Bradley Curve**다. 영문은 직역하지 말고 표준어로:

| 국문 | 영문 (Bradley Curve 표준) |
|---|---|
| 불안전한 상태 | Unsafe |
| 무의식적으로 지키는 안전 | Reactive |
| 마지못해 지키는 안전 | Dependent |
| 스스로 지키는 안전 | Independent |
| 상호개입의 안전 | Interdependent |

---

## 8. 이 분석의 한계 (정직하게)

1. **JS 안의 문구는 일부만 잡혔다.** 동적으로 만드는 DOM·차트 라벨·유효성 메시지는 정적 HTML에
   안 나온다. **원본 소스(Thymeleaf 템플릿 + JS)를 받으면 정확도가 크게 올라간다.**
2. **상세·수정 화면 다수를 못 봤다** — `/insert`는 봤지만 `/update/{id}`는 실 데이터 id가 필요하다.
3. **역할별 화면 차이를 못 봤다** — 관리자 세션으로만 수집했다. 원도급·하수급·기술인 계정으로 각각
   봐야 메뉴·필드 차이가 드러난다(같은 URL이 역할별로 다르게 렌더된다).
4. **엑셀 다운로드 양식**(진단관리·기술인·VOC)의 헤더도 번역 대상인데 확인 못 했다.

---

## 9. 발견된 이슈 (발주사 보고 대상)

| # | 내용 | 심각도 |
|---|---|---|
| 1 | **`/admin/dashboard`가 인증 없이 열린다.** 실제 고객사명(SK하이닉스 청주 훅업공사)·협력사명(세보엠이씨)·사고 통계가 그대로 노출. 나머지 27개는 정상적으로 302 | **높음** |
| 2 | **Thymeleaf 표현식이 HTML로 새어나온다.** `th:href`가 아니라 `href`로 써서 서버가 처리하지 않고 통과 — 해당 링크는 동작하지 않는다 | 중 |
| 3 | 브랜드 불일치 — 웹 "GUARDIAN Fieldmaster" vs 기술인 앱 "트로이스세이프티" | 중 (번역 전 확정 필요) |
| 4 | 표 컬럼명 원문 불일치 (`생년월일 / 사업자번호` vs `사업자등록번호` 등) | 낮음 (번역 전 정리 권장) |

**이슈 2의 근거**
```html
href="${#authorization.expression('hasRole(''ROLE_ABOVE'')') ? '/above/engineerdashboard' : ...}"
href="@{/admin/underattendance/{id}(id=${#authentication.principal.under_idx})}"
```

---

## 10. 다음 단계 제안

1. **원본 소스 확보** — §8의 한계 대부분이 해소된다. 가장 효율이 높은 한 수.
2. **역할별 계정 3개로 재수집** — 원도급·하수급·기술인. 역할별 화면 차이 확정.
3. **원문 정리** — 컬럼명·브랜드명 통일 (번역보다 **먼저** 해야 한다. 나중에 하면 두 번 번역한다)
4. **용어집 확정** — §7을 발주사와 합의. 이게 흔들리면 전체 재작업이다.
5. **`frontend/web` i18n 구조 구축** — 화면 4개로 패턴 검증 → admin 24개로 확장
6. **백엔드 갭 7개 우선순위 협의** (§4) — 재구축이라면 이 도메인들의 개발 일정이 필요하다
