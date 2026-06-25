# 가디언 원본 — 검증된 API·화면 계약

`web-scraper` 스킬 방법론(Phase 0~5)으로 **인증된 세션에서 직접 확인**한 것.
이전 분석은 로그인 없이 HTML만 긁어 추측이 섞였다 — 이 문서는 **실제로 재생해 200을 받은
엔드포인트와 응답 구조**만 담는다. 추측은 "미확인"으로 표시한다.

수집일: 2026-07-28 · 세션: 관리자(김창섭) · 도구: curl + Playwright(proxy-mcp 미설치 대체)

---

## 1. 스택 (확인)

```
nginx/1.24.0 (Ubuntu) + Spring Security(CSRF: X-CSRF-TOKEN 헤더)
Thymeleaf 서버 렌더 + jQuery + Bootstrap 5.3.3 + ECharts
세션: JSESSIONID 쿠키 (HttpOnly). 미인증 접근은 302 /admin/login
```

⚠️ **없는 경로에 404가 아니라 200 + 404 템플릿(≈655 bytes)을 준다.** 경로 존재 여부를
상태코드로 판단하면 안 된다 — 제목(`<title>404 NOT FOUND`)이나 크기로 걸러야 한다.
(이 함정 때문에 이전에 `/above/admin/*`을 "존재한다"고 잘못 판단했다. 실재하지 않는다.)

## 2. GNB (확정 — 깊이 추적 파싱)

내 `frontend/web/src/console/nav.ts`와 **구조가 정확히 일치**한다. 11개 최상위, 4개 드롭다운.

| | 경로 |
|---|---|
| · 현장정보 | `/admin/field` |
| ▼ 대시보드 | 원도급사 `/admin/dashboard` · 하수급사 `/admin/underdashboard` · 기술인 `/admin/engineerdashboard` |
| · 원도급사 | `/admin/abovecontractor` |
| · 출역현황 | `/admin/underattendance` |
| · 건설기계 | `/admin/machine/insert` |
| · 하수급사 | `/admin/undercontractor` |
| · 기술인 | `/admin/engineer` |
| ▼ 진단관리 | 감점 `/admin/diagnostic?pointField=deducted` · 가점 `?pointField=increase` |
| · 평가관리 | `/admin/evaluation` |
| ▼ 공지사항 | 하수급사공지 `/admin/undernotice` · 기술인공지 `/admin/engineernotice` · 자료실 `/admin/reference` · VOC `/admin/voc` |
| ▼ 관리자 | 관리자정보 `/admin/manager` · **접속이력 `/admin/history`** |

**정정**: 접속이력 경로는 `/admin/managerhistory`가 아니라 **`/admin/history`**다.
(내 라우트는 `/manager/history`라 내부적으로는 일관되지만, 원본 URL과는 다르다.)

## 3. 실제 API 엔드포인트 (재생 검증)

이전엔 못 봤던 것들 — 트래픽 인터셉트로 발견하고 curl로 재생 확인.

### 3.1 현장 스코프 파라미터: `fldIdx`
전 화면이 `fldIdx`(현장 id)로 스코프된다. 하수급사는 `underIdx`, 기술인은 `engnrIdx`.
```
GET /admin/selectfieldRoleAdmin
→ [{"fldIdx":29,"fldNM":"SK 하이닉스 이천 훅업 공사"},{"fldIdx":32,"fldNM":"…인프라분과…"},{"fldIdx":34,"fldNM":"SK하이닉스 청주 훅업공사"}]
```

### 3.2 진단 등록 연쇄 (실제 경로 — 내 추측과 이름이 다름)
```
GET /admin/diagnostic/field-lines?fldIdx=29
→ [{"uid":1,"fld_idx":29,"line_name":"M14 라인"},{"uid":2,…"M16 라인"},{"uid":3,…"P&T5라인"}]

GET /admin/diagnostic/field-subcontractors?fldIdx=29
→ 하수급사 목록 (above_under_idx, under_idx, under_nm, 페이지네이션 메타 포함)

GET /admin/engineer/by-under?underIdx=35     → 그 하수급사 소속 기술인 54건
GET /admin/under/by-above?aboveIdx=1         → 원도급사 하위 하수급사

⚠️ get-field-list / get-evaluation-class / get-evaluation-category 는
   GET·POST 모두 302 또는 404템플릿 — 파라미터·메서드 미확인 (Phase 3 gap)
```

### 3.3 대시보드 집계 API
```
GET /api/dashboard/attendance/by-position?fldIdx=29
→ [{"position":"MACHINE","duty":null,"todayCount":6},{"position":"LEADER",…"todayCount":4}]
  ⚠️ position 값이 영문 코드(MACHINE/LEADER/…) — 내 코드값과 대조 필요

# 하수급사 감점 6종 분해 (내 대시보드엔 전혀 없는 분석)
GET /api/dashboard/under/{축}-bucket-minus-summary?underIdx=35&fldIdx=29
  축 = age | career | position | tenure | time | weekday
  age    → [{"ageBucket":"20대","totalMinusCases":2,"operationMonths":10,"monthlyAvgCases":0.2},…]
  career → [{"careerBucket":"1년미만","totalMinusCases":26,…},{"1~3년미만"…},{"3~10년미만"…}]
  time   → [{"timeLabel":"09:00","totalMinusCases":3},{"09:30"…}]  ← 시간대별 감점 분포
  weekday→ [{"weekdayLabel":"월요일","totalMinusCases":8},…]        ← 요일별
```

### 3.4 외부 연동 (내 구현에 없음)
```
GET /api/weather              → 실시간 기상 {ta:29.8,hm:76,ws:6.8,stationName:"서울특별시",…}
GET /api/weather?lat=&lon=    → 좌표 기반
GET /api/rss/moel/latest      → 고용노동부 공지 RSS {title,date,link}  (Breaking News 티커의 실제 소스)
GET /engineer/dashboard-profile?engnrIdx=1201 → 개인 프로필
```

## 4. 개인정보 노출 (보안 — 클라이언트 시스템 이슈)

`GET /engineer/dashboard-profile?engnrIdx={id}`가 **PII를 평문으로** 반환한다:
```
engnrNm(이름) · engnrBirthdt(생년월일) · engnrCellnum(휴대폰) ·
engnrAddr1/2(주소 전체) · engnrBloodType1/2(혈액형)
```
`engnrIdx`는 순번(1201…)이라 **열거 가능**하다. `/admin/dashboard`가 여전히 쿠키 없이
HTTP 200으로 뜨는 것과 합쳐지면 심각하다. (이건 원본 시스템의 문제 — 우리 백엔드는
이미 `masterScope` + 소속 제한으로 막혀 있다.)

## 5. 내 구현과의 차이 (수정 대상)

| # | 원본 | 내 구현 | 조치 |
|---|---|---|---|
| A | 상단이 **정보 카드 6개**(날씨·RSS·현장·발주처·원도급사·슬로건) + 라인·분기 셀렉트 **2개**만 | 발주처·현장·라인·분기 셀렉트 **4개** | Topbar 재설계 |
| B | **날씨 위젯** (`/api/weather`) | 없음 | 추가 |
| C | Breaking News = **고용노동부 RSS** (`/api/rss/moel/latest`, 날짜 표시) | 고정 문구 하드코딩 | RSS 연동 |
| D | 직위 = 소장·안전·공사·설계·정산·**품질**·기타 | 팀장 있음(오류), 품질 없음 | 코드 교정 |
| E | 하수급사 대시보드에 **감점 6종 분해**(연령·경력·직위·근속·시간대·요일) | 없음 | 위젯 추가 (선택) |
| F | 기술인 대시보드: 근로자정보·보건상태 게이지·**최종 진단 등급(DuPont 곡선)**·등급 순위·법적서류 | 단순 구성 | 대조 후 보강 |
| G | 위원회 화면에 **개최/미개최 토글 + 이행률(%)** 컬럼 | 참석률·의결·처리만 | 컬럼 추가 |
| H | 접속이력 URL `/admin/history` | `/manager/history` | 내부 일관, 무해 |
| I | position 값이 영문 코드(MACHINE/LEADER/ASSISTANCE…) | 내 코드값과 다를 수 있음 | 대조 필요 |

## 6. 자기 반박 (Phase 5c)

- **진단 등록 연쇄 3개 API가 미확인**(get-field-list/evaluation-class/category). GET·POST 모두
  302/404를 받았다 — 다른 파라미터명이나 referer 헤더를 요구할 수 있다. 화면 JS를 더 파야 한다.
- **하수급사·기술인 계정으로는 접속 못 했다.** 관리자 세션 하나뿐이라, 소속별 접근 범위
  (내가 추론한 principal 표)는 여전히 **직접 검증 못 함**. 대시보드 화면 구조만 봤다.
- position 영문 코드의 전체 목록 미확보 — 표본에 MACHINE·LEADER·ASSISTANCE만 나왔다.
- 세션 만료 시 재수집 필요. 수집 시점의 데이터라 값 자체는 참고용.
