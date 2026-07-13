#!/usr/bin/env bash
# 백엔드 전체 흐름 스모크 — 평가표 → 현장 → 업체 → 기술인 → 진단 → 승인 → 대시보드
set -uo pipefail
API=http://localhost:8085/api/v1
FAIL=0
ok(){ printf "  \033[32m✓\033[0m %s\n" "$1"; }
no(){ printf "  \033[31m✗\033[0m %s\n     %s\n" "$1" "$2"; FAIL=$((FAIL+1)); }

j(){ python3 -c "import sys,json;d=json.load(sys.stdin);
import functools;
v=d
for k in '$1'.split('.'):
    v = v[int(k)] if k.isdigit() else v.get(k) if isinstance(v,dict) else None
print(v if v is not None else '')" 2>/dev/null; }

EMAIL="smoke$(date +%s)@wfm.test"
echo "── 인증 ──"
SIGNUP=$(curl -s -X POST $API/auth/signup -H 'Content-Type: application/json' \
  -d "{\"orgName\":\"세보엠이씨\",\"email\":\"$EMAIL\",\"password\":\"Passw0rd!23\"}")
[ -n "$(echo "$SIGNUP" | j payload.orgId)" ] && ok "조직·계정 생성" || no "회원가입" "$SIGNUP"
LOGIN=$(curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"Passw0rd!23\"}")
TOKEN=$(echo "$LOGIN" | j payload.accessToken)
[ -n "$TOKEN" ] && ok "로그인·토큰 발급" || no "로그인" "$LOGIN"
[ -z "$TOKEN" ] && exit 1
H=(-H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json')

echo "── 1) 평가표 (진단 항목 마스터) ──"
EV=$(curl -s -X POST $API/evaluations "${H[@]}" \
  -d '{"name":"안전보건 감점지표 (원도급사/하수급사 공통)","pointType":"minus","itemCount":40}')
EVID=$(echo "$EV" | j payload.id)
[ -n "$EVID" ] && ok "감점표 생성" || no "감점표 생성" "$EV"

EVP=$(curl -s -X POST $API/evaluations "${H[@]}" \
  -d '{"name":"안전보건 가점활동 (원도급사/하수급사 공통)","pointType":"plus","itemCount":40}')
EVPID=$(echo "$EVP" | j payload.id)
[ -n "$EVPID" ] && ok "가점표 생성" || no "가점표 생성" "$EVP"

ITEMS=$(curl -s -X PUT $API/evaluations/$EVID/items "${H[@]}" -d '{
  "classes":[{"name":"보호구","sortOrder":0},{"name":"추락·개구부","sortOrder":1}],
  "items":[]}')
CLS=$(curl -s $API/evaluations/$EVID "${H[@]}")
C1=$(echo "$CLS" | j payload.classes.0.id)
[ -n "$C1" ] && ok "분류 저장 (보호구)" || no "분류 저장" "$ITEMS"

# ⚠️ 배점 소수 — 여기가 이번 재작성의 핵심 검증 지점
SAVE=$(curl -s -X PUT $API/evaluations/$EVID/items "${H[@]}" -d "{
  \"classes\":[{\"id\":\"$C1\",\"name\":\"보호구\",\"sortOrder\":0}],
  \"items\":[{\"classId\":\"$C1\",\"no\":1,\"name\":\"안전모 미착용\",\"point\":0.2},
             {\"classId\":\"$C1\",\"no\":2,\"name\":\"안전화 미착용\",\"point\":0.15}]}")
DETAIL=$(curl -s $API/evaluations/$EVID "${H[@]}")
P1=$(echo "$DETAIL" | j payload.items.0.point)
ITEMID=$(echo "$DETAIL" | j payload.items.0.id)
[ "$P1" = "0.2" ] && ok "배점 소수 보존: point=$P1 (int였다면 0)" || no "배점 소수" "point=$P1"

echo "── 2) 현장 (진단표 배정 + 직무별 필수서류) ──"
SITE=$(curl -s -X POST $API/sites "${H[@]}" -d "{
  \"code\":\"PG-2026-01\",\"name\":\"SK하이닉스 청주 훅업공사\",\"startDate\":\"2026-03-02\",
  \"orderer\":\"SK하이닉스\",\"evaluationPlusId\":\"$EVPID\",\"evaluationMinusId\":\"$EVID\",
  \"machineTarget\":30,\"noAccidentTarget\":365,\"noAccidentSince\":\"2025-10-16\",
  \"lines\":[{\"name\":\"M14\"},{\"name\":\"M16\"}],
  \"requiredDocs\":[{\"duty\":\"signaler\",\"docName\":\"신호수 교육이수증\",\"validity\":\"m12\"}]}")
SID=$(echo "$SITE" | j payload.id)
[ -n "$SID" ] && ok "현장 생성 + 진단표 배정" || no "현장 생성" "$SITE"

SDET=$(curl -s $API/sites/$SID "${H[@]}")
NL=$(echo "$SDET" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['payload']['lines']))" 2>/dev/null)
ND=$(echo "$SDET" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['payload']['requiredDocs']))" 2>/dev/null)
LINEID=$(echo "$SDET" | j payload.lines.0.id)
[ "$NL" = "2" ] && ok "라인 2개 저장" || no "라인" "$NL개"
[ "$ND" = "1" ] && ok "직무별 필수서류 저장" || no "필수서류" "$ND개"

DUP=$(curl -s -o /dev/null -w '%{http_code}' -X POST $API/sites "${H[@]}" \
  -d '{"code":"PG-2026-01","name":"중복","startDate":"2026-01-01"}')
[ "$DUP" = "409" ] && ok "현장코드 중복 차단 (409)" || no "중복 차단" "HTTP $DUP"

echo "── 3) 업체 ──"
SUB=$(curl -s -X POST $API/contractors "${H[@]}" -d "{
  \"type\":\"under\",\"name\":\"(주)대명이엔지\",\"businessNo\":\"456-78-90123\",
  \"representative\":\"이대표\",\"sites\":[{\"siteId\":\"$SID\"}]}")
SUBID=$(echo "$SUB" | j payload.id)
[ -n "$SUBID" ] && ok "하수급사 생성 + 현장 투입" || no "하수급사" "$SUB"

BYSITE=$(curl -s "$API/contractors?type=under&siteId=$SID" "${H[@]}" | j payload.total)
[ "$BYSITE" = "1" ] && ok "현장 필터 동작 (컨텍스트바)" || no "현장 필터" "total=$BYSITE"

echo "── 4) 기술인 + 서류 신호등 ──"
ENG=$(curl -s -X POST $API/engineers "${H[@]}" -d "{
  \"name\":\"홍길동\",\"nameEn\":\"HONG GILDONG\",\"birthDate\":\"1985-06-01\",
  \"contractorId\":\"$SUBID\",\"siteId\":\"$SID\",\"duty\":\"signaler\",\"position\":\"skilled\"}")
EID=$(echo "$ENG" | j payload.id)
DOCST=$(echo "$ENG" | j payload.docStatus)
[ "$DOCST" = "action" ] && ok "서류 미제출 → 🔴 action (자동 판정)" || no "서류 판정" "docStatus=$DOCST"

# 유효한 서류 제출 → 🟢 로 바뀌어야 한다
RDOC=$(echo "$SDET" | j payload.requiredDocs.0.id)
UPD=$(curl -s -X PATCH $API/engineers/$EID "${H[@]}" -d "{
  \"documents\":[{\"requiredDocId\":\"$RDOC\",\"docName\":\"신호수 교육이수증\",\"issuedAt\":\"2026-06-01\"}]}")
DOCST2=$(echo "$UPD" | j payload.docStatus)
[ "$DOCST2" = "normal" ] && ok "유효 서류 제출 → 🟢 normal" || no "서류 재판정" "docStatus=$DOCST2"

# 만료된 서류 → 다시 🔴
UPD2=$(curl -s -X PATCH $API/engineers/$EID "${H[@]}" -d "{
  \"documents\":[{\"requiredDocId\":\"$RDOC\",\"docName\":\"신호수 교육이수증\",\"issuedAt\":\"2024-01-01\"}]}")
DOCST3=$(echo "$UPD2" | j payload.docStatus)
[ "$DOCST3" = "action" ] && ok "만료 서류 → 🔴 action" || no "만료 판정" "docStatus=$DOCST3"

FILT=$(curl -s "$API/engineers?docStatus=action&siteId=$SID" "${H[@]}" | j payload.total)
[ "$FILT" = "1" ] && ok "대시보드→명단 필터 동선 (?docStatus=action)" || no "서류상태 필터" "total=$FILT"

# 한글 쿼리는 반드시 퍼센트 인코딩 — 원시 UTF-8은 Node HTTP 파서가 400으로 거절한다(브라우저는 항상 인코딩한다)
SEARCH=$(curl -s -G "$API/engineers/search" --data-urlencode "keyword=홍" --data-urlencode "contractorId=$SUBID" "${H[@]}" | j payload.0.name)
[ "$SEARCH" = "홍길동" ] && ok "진단 5단계 기술인 검색" || no "기술인 검색" "$SEARCH"

echo "── 5) 진단 연쇄 조회 ──"
LC=$(curl -s "$API/diagnostics/lookup/classes?siteId=$SID&evlStatus=IND_MINUS" "${H[@]}")
LCID=$(echo "$LC" | j payload.0.id)
[ "$LCID" = "$C1" ] && ok "3단계: 현장 배정표의 분류만 반환" || no "분류 조회" "$LC"

LI=$(curl -s "$API/diagnostics/lookup/items?classId=$C1" "${H[@]}")
LIP=$(echo "$LI" | j payload.0.point)
[ "$LIP" = "0.2" ] && ok "4단계: 항목·배점 (소수 유지)" || no "항목 조회" "point=$LIP"

echo "── 6) 진단 등록 · 점수 계산 · 승인 ──"
DG=$(curl -s -X POST $API/diagnostics "${H[@]}" -d "{
  \"evlStatus\":\"IND_MINUS\",\"siteId\":\"$SID\",\"lineId\":\"$LINEID\",
  \"contractorId\":\"$SUBID\",\"engineerId\":\"$EID\",\"itemId\":\"$ITEMID\",
  \"caseCount\":3,\"detectedAt\":\"2026-07-26T14:30:00Z\"}")
DID=$(echo "$DG" | j payload.id)
TOT=$(echo "$DG" | j payload.totalScore)
APV=$(echo "$DG" | j payload.approval)
# 0.2 × 3 = 0.6 — 문자열 접합이면 "0.20.20.2", int면 0
[ "$TOT" = "0.6" ] && ok "총점 서버 계산: 0.2 × 3 = $TOT" || no "총점 계산" "totalScore=$TOT"
[ "$APV" = "pending" ] && ok "초기 상태 승인대기" || no "초기 상태" "$APV"

# 개인 진단인데 기술인 없이 → 400
BAD=$(curl -s -o /dev/null -w '%{http_code}' -X POST $API/diagnostics "${H[@]}" -d "{
  \"evlStatus\":\"IND_MINUS\",\"siteId\":\"$SID\",\"contractorId\":\"$SUBID\",
  \"itemId\":\"$ITEMID\",\"caseCount\":1,\"detectedAt\":\"2026-07-26T14:30:00Z\"}")
[ "$BAD" = "400" ] && ok "개인 진단인데 대상 기술인 없음 → 400" || no "대상 강제" "HTTP $BAD"

# 반려에 사유 없으면 400
NOR=$(curl -s -o /dev/null -w '%{http_code}' -X POST $API/diagnostics/$DID/decision "${H[@]}" \
  -d '{"status":"rejected"}')
[ "$NOR" = "400" ] && ok "반려 사유 누락 → 400" || no "반려 사유 강제" "HTTP $NOR"

APPR=$(curl -s -X POST $API/diagnostics/$DID/decision "${H[@]}" -d '{"status":"approved"}')
[ "$(echo "$APPR" | j payload.approval)" = "approved" ] && ok "승인 처리" || no "승인" "$APPR"

# 승인된 건 수정 차단
LOCK=$(curl -s -o /dev/null -w '%{http_code}' -X PATCH $API/diagnostics/$DID "${H[@]}" -d '{"caseCount":9}')
[ "$LOCK" = "409" ] && ok "승인된 진단 수정 차단 (409)" || no "확정 잠금" "HTTP $LOCK"

# 잘못된 전이: approved → approved
BADT=$(curl -s -o /dev/null -w '%{http_code}' -X POST $API/diagnostics/$DID/decision "${H[@]}" -d '{"status":"approved"}')
[ "$BADT" = "409" ] && ok "잘못된 상태 전이 차단 (409)" || no "전이 규칙" "HTTP $BADT"

HIST=$(curl -s $API/diagnostics/$DID "${H[@]}" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['payload']['history']))" 2>/dev/null)
[ "$HIST" = "1" ] && ok "승인 이력 기록" || no "승인 이력" "$HIST건"

echo "── 7) 출역 · 기계 · 위원회 · 보건 ──"
ATT=$(curl -s -X POST $API/attendances "${H[@]}" -d "{
  \"siteId\":\"$SID\",\"workDate\":\"2026-07-27\",\"rows\":[
   {\"group\":\"worker\",\"male\":452,\"female\":46,\"other\":12,\"foreigner\":128,\"elderly\":64},
   {\"group\":\"manager\",\"male\":36,\"female\":4},
   {\"group\":\"engineer\",\"male\":112,\"female\":12,\"other\":3}]}")
[ "$(echo "$ATT" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['payload']))" 2>/dev/null)" = "3" ] \
  && ok "출역 3구분 저장" || no "출역 저장" "$ATT"

# 같은 날 재저장 = 정정 (행이 늘면 안 된다)
curl -s -X POST $API/attendances "${H[@]}" -d "{
  \"siteId\":\"$SID\",\"workDate\":\"2026-07-27\",\"rows\":[{\"group\":\"worker\",\"male\":500}]}" >/dev/null
ATOT=$(curl -s "$API/attendances?siteId=$SID" "${H[@]}" | j payload.total)
[ "$ATOT" = "3" ] && ok "같은 날 재입력 = 정정 (upsert, 여전히 3행)" || no "출역 upsert" "total=$ATOT"

MC=$(curl -s -X POST $API/machines "${H[@]}" -d "{\"siteId\":\"$SID\",\"type\":\"aerialLift\",\"plateNo\":\"12가3456\"}")
[ -n "$(echo "$MC" | j payload.id)" ] && ok "건설기계 등록" || no "건설기계" "$MC"

CM=$(curl -s -X POST $API/committees "${H[@]}" -d "{
  \"siteId\":\"$SID\",\"year\":2026,\"quarter\":3,\"attendanceRate\":95,\"resolutions\":5,\"processed\":3}")
[ -n "$(echo "$CM" | j payload.id)" ] && ok "위원회 분기 실적" || no "위원회" "$CM"

CMB=$(curl -s -o /dev/null -w '%{http_code}' -X POST $API/committees "${H[@]}" -d "{
  \"siteId\":\"$SID\",\"year\":2026,\"quarter\":4,\"resolutions\":2,\"processed\":9}")
[ "$CMB" = "400" ] && ok "처리 > 의결 차단 (400)" || no "위원회 검증" "HTTP $CMB"

HR=$(curl -s -X POST $API/health-records "${H[@]}" -d "{
  \"siteId\":\"$SID\",\"year\":2026,\"quarter\":3,\"focusCount\":18,\"cardioHighCount\":4,\"findingCount\":27}")
[ -n "$(echo "$HR" | j payload.id)" ] && ok "보건 분기 집계" || no "보건" "$HR"

echo "── 8) 콘텐츠 ──"
NT=$(curl -s -X POST $API/notices "${H[@]}" -d '{"target":"under","subject":"인프라 분과 공통과제 운영 일정 안내","pinned":true}')
[ -n "$(echo "$NT" | j payload.id)" ] && ok "공지 등록" || no "공지" "$NT"
VC=$(curl -s -X POST $API/vocs "${H[@]}" -d '{"category":"improvement","subject":"3층 개구부 안전난간 요청","writerName":"홍길동"}')
VCID=$(echo "$VC" | j payload.id)
RP=$(curl -s -X POST $API/vocs/$VCID/replies "${H[@]}" -d '{"body":"조치 완료했습니다.","status":"closed"}')
[ "$(echo "$RP" | j payload.status)" = "closed" ] && ok "VOC 답변 + 상태 변경" || no "VOC 답변" "$RP"

echo "── 9) 대시보드 ──"
DASH=$(curl -s "$API/dashboard/above?siteId=$SID&year=2026&quarter=3" "${H[@]}")
DEM=$(echo "$DASH" | j payload.risk.demerit)
NAD=$(echo "$DASH" | j payload.risk.noAccidentDays.current)
DOCA=$(echo "$DASH" | j payload.documents.action)
MRATE=$(echo "$DASH" | j payload.machines.rate)
CQ3=$(echo "$DASH" | j payload.committee.2.resolutions)
[ "$DEM" = "0.6" ] && ok "위험 집계에 승인 진단 반영: demerit=$DEM" || no "위험 집계" "demerit=$DEM"
[ -n "$NAD" ] && [ "$NAD" -gt 0 ] && ok "무재해 일수 산출: ${NAD}일" || no "무재해 일수" "$NAD"
[ "$DOCA" = "1" ] && ok "제출서류 현황 🔴 1명" || no "서류 현황" "action=$DOCA"
[ -n "$MRATE" ] && ok "건설기계 목표 대비: ${MRATE}%" || no "기계 달성률" "$MRATE"
[ "$CQ3" = "5" ] && ok "위원회 4분기 고정 배열" || no "위원회 집계" "$CQ3"

UD=$(curl -s "$API/dashboard/under?siteId=$SID" "${H[@]}" | j payload.ranking.demerit.0.name)
[ "$UD" = "(주)대명이엔지" ] && ok "하수급사 대시보드 순위" || no "하수급사 대시보드" "$UD"
ED=$(curl -s "$API/dashboard/engineer?siteId=$SID&year=2026&quarter=3" "${H[@]}" | j payload.ranking.demerit.0.name)
[ "$ED" = "홍길동" ] && ok "기술인 대시보드 개인 순위" || no "기술인 대시보드" "$ED"

echo "── 10) 권한·격리 ──"
NOAUTH=$(curl -s -o /dev/null -w '%{http_code}' $API/sites)
[ "$NOAUTH" = "401" ] && ok "토큰 없으면 401" || no "인증 강제" "HTTP $NOAUTH"
DIRECT=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:8082/sites 2>/dev/null || echo "000")
[ "$DIRECT" = "400" ] || [ "$DIRECT" = "000" ] && ok "core 직접 접근 차단 (신원 헤더 없음)" || no "core 우회" "HTTP $DIRECT"

echo
[ $FAIL -eq 0 ] && printf "\033[32m전부 통과\033[0m\n" || printf "\033[31m실패 %d건\033[0m\n" $FAIL
exit $FAIL
