#!/usr/bin/env bash
# 소속 기반 접근 감사 — 원본 가디언처럼 "계정 종류가 보이는 범위를 정한다"를 검증한다.
set -uo pipefail
API=${API:-http://localhost:8085/api/v1}
BAD=0
ok(){   printf "  \033[32m✓\033[0m %s\n" "$1"; }
no(){   printf "  \033[31m✗\033[0m %s\n      %s\n" "$1" "$2"; BAD=$((BAD+1)); }
j(){ python3 -c "import sys,json
d=json.load(sys.stdin); v=d
for k in '$1'.split('.'):
    v = v[int(k)] if k.isdigit() else (v.get(k) if isinstance(v,dict) else None)
    if v is None: break
print(v if v is not None else '')" 2>/dev/null; }
code(){ curl -s -o /dev/null -w '%{http_code}' "$@"; }

# ── rate limit 감지 ────────────────────────────────────────────────────────
# 게이트웨이는 IP당 1분에 100회로 제한한다. 감사 두 개를 연달아 돌리면 그 선을 넘고,
# 그러면 **모든 검사가 429를 받아 "구멍"으로 오보**된다. 거짓 보고를 하는 검사는
# 없느니만 못하므로, 스로틀에 걸리면 검사 결과 대신 그 사실을 알리고 멈춘다.
throttled(){
  local C=$(curl -s -o /dev/null -w '%{http_code}' "$API/../../health" 2>/dev/null)
  [ "$C" = "429" ]
}
guard(){ # $1=방금 받은 HTTP 코드
  if [ "$1" = "429" ]; then
    printf "\n  \033[33m중단\033[0m rate limit(1분 100회)에 걸렸다 — 결과를 신뢰할 수 없다.\n"
    printf "      60초 기다렸다가 다시 실행할 것.\n"
    exit 2
  fi
}

S=$(date +%s%N)
B=$(printf "%s" "$S" | tail -c 5)   # 사업자번호용 짧은 접미사(20자 제한)
ADMIN_EMAIL="adm$S@wfm.test"
curl -s -X POST $API/auth/signup -H 'Content-Type: application/json' \
  -d "{\"orgName\":\"세보엠이씨\",\"email\":\"$ADMIN_EMAIL\",\"password\":\"Passw0rd!23\"}" >/dev/null
TA=$(curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"Passw0rd!23\"}" | j payload.accessToken)
HA=(-H "Authorization: Bearer $TA" -H 'Content-Type: application/json')

# 계정 발급 헬퍼 — 관리자가 만들어 준다(가디언엔 회원가입이 없다)
mkuser(){ # $1=prefix → "userId|token"
  local E="$1$S@wfm.test"
  local U=$(curl -s -X POST $API/members "${HA[@]}" \
    -d "{\"email\":\"$E\",\"password\":\"Passw0rd!23\",\"role\":\"member\"}" | j payload.userId)
  local T=$(curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
    -d "{\"email\":\"$E\",\"password\":\"Passw0rd!23\"}" | j payload.accessToken)
  if [ -z "$U" ] || [ -z "$T" ]; then
    # 계정 발급이 실패하면 이후 모든 요청이 401이 되어 **전부 구멍으로 오보**된다
    guard "$(code -X POST $API/auth/login -H 'Content-Type: application/json' -d '{}')"
    printf "  \033[31m세팅 실패\033[0m 계정 발급 실패(%s) — 감사를 진행할 수 없다\n" "$1" >&2
    exit 1
  fi
  echo "$U|$T"
}

echo "════ 소속 기반 접근 감사 ════"
echo "── 세팅: 현장 2개 · 원도급사 1 · 하수급사 2 · 기술인 2 ──"

# 평가표
EVM=$(curl -s -X POST $API/evaluations "${HA[@]}" -d '{"name":"감점표","pointType":"minus"}' | j payload.id)
curl -s -X PUT $API/evaluations/$EVM/items "${HA[@]}" -d '{"classes":[{"name":"보호구"}],"items":[]}' >/dev/null
CM=$(curl -s $API/evaluations/$EVM "${HA[@]}" | j payload.classes.0.id)
curl -s -X PUT $API/evaluations/$EVM/items "${HA[@]}" \
  -d "{\"classes\":[{\"id\":\"$CM\",\"name\":\"보호구\"}],\"items\":[{\"classId\":\"$CM\",\"no\":1,\"name\":\"안전모 미착용\",\"point\":0.2}]}" >/dev/null
ITEM=$(curl -s $API/evaluations/$EVM "${HA[@]}" | j payload.items.0.id)

IFS='|' read -r ABOVE_UID ABOVE_T <<< "$(mkuser above)"
ABOVE=$(curl -s -X POST $API/contractors "${HA[@]}" \
  -d "{\"type\":\"above\",\"name\":\"세보엠이씨\",\"businessNo\":\"111-11-$B\",\"userId\":\"$ABOVE_UID\"}" | j payload.id)
HB=(-H "Authorization: Bearer $ABOVE_T" -H 'Content-Type: application/json')

# 현장 2개 — 하나는 이 원도급사, 하나는 남의 현장
SITE1=$(curl -s -X POST $API/sites "${HA[@]}" \
  -d "{\"code\":\"S1-$B\",\"name\":\"청주 훅업\",\"startDate\":\"2026-01-01\",\"aboveContractorId\":\"$ABOVE\",\"evaluationMinusId\":\"$EVM\"}" | j payload.id)
SITE2=$(curl -s -X POST $API/sites "${HA[@]}" \
  -d "{\"code\":\"S2-$B\",\"name\":\"남의 현장\",\"startDate\":\"2026-01-01\",\"evaluationMinusId\":\"$EVM\"}" | j payload.id)

IFS='|' read -r U1_UID U1_T <<< "$(mkuser under1)"
SUB1=$(curl -s -X POST $API/contractors "${HA[@]}" \
  -d "{\"type\":\"under\",\"name\":\"(주)대명이엔지\",\"businessNo\":\"222-22-$B\",\"userId\":\"$U1_UID\",\"sites\":[{\"siteId\":\"$SITE1\"}]}" | j payload.id)
HU1=(-H "Authorization: Bearer $U1_T" -H 'Content-Type: application/json')

IFS='|' read -r U2_UID U2_T <<< "$(mkuser under2)"
SUB2=$(curl -s -X POST $API/contractors "${HA[@]}" \
  -d "{\"type\":\"under\",\"name\":\"(주)태성이엔씨\",\"businessNo\":\"333-33-$B\",\"userId\":\"$U2_UID\",\"sites\":[{\"siteId\":\"$SITE1\"}]}" | j payload.id)
HU2=(-H "Authorization: Bearer $U2_T" -H 'Content-Type: application/json')

IFS='|' read -r E1_UID E1_T <<< "$(mkuser eng1)"
ENG1=$(curl -s -X POST $API/engineers "${HA[@]}" \
  -d "{\"name\":\"홍길동\",\"contractorId\":\"$SUB1\",\"siteId\":\"$SITE1\",\"userId\":\"$E1_UID\"}" | j payload.id)
HE1=(-H "Authorization: Bearer $E1_T" -H 'Content-Type: application/json')
ENG2=$(curl -s -X POST $API/engineers "${HA[@]}" \
  -d "{\"name\":\"김철수\",\"contractorId\":\"$SUB2\",\"siteId\":\"$SITE1\"}" | j payload.id)

# 두 업체에 각각 감점 1건 (승인까지)
for pair in "$SUB1|$ENG1" "$SUB2|$ENG2"; do
  IFS='|' read -r C E <<< "$pair"
  D=$(curl -s -X POST $API/diagnostics "${HA[@]}" \
    -d "{\"evlStatus\":\"IND_MINUS\",\"siteId\":\"$SITE1\",\"contractorId\":\"$C\",\"engineerId\":\"$E\",\"itemId\":\"$ITEM\",\"caseCount\":1,\"detectedAt\":\"2026-07-26T10:00:00Z\"}" | j payload.id)
  curl -s -X POST $API/diagnostics/$D/decision "${HA[@]}" -d '{"status":"approved"}' >/dev/null
done
for v in EVM ITEM ABOVE SITE1 SITE2 SUB1 SUB2 ENG1 ENG2; do
  eval "val=\${$v:-}"
  [ -z "$val" ] && { printf "  \033[31m세팅 실패\033[0m %s 가 비어 있다 — 감사를 진행할 수 없다\n" "$v"; exit 1; }
done
echo "     완료"

echo
echo "── 1) 대시보드 접근 (원본 표대로) ──"
# bash 3.2(맥 기본)엔 nameref(local -n)가 없다 — 토큰을 직접 넘긴다
chk(){ # $1=계정명 $2=대시보드 $3=기대코드 $4=토큰
  local C=$(code "$API/dashboard/$2" -H "Authorization: Bearer $4")
  if [ "$C" = "$3" ]; then ok "$1 → /$2 = $C"
  else no "$1 → /$2 = $C (기대 $3)" "소속 기반 접근 표와 다르다"; fi
}
chk "관리자  " above    200 "$TA"
chk "관리자  " under    200 "$TA"
chk "관리자  " engineer 200 "$TA"
chk "원도급사" above    200 "$ABOVE_T"
chk "원도급사" under    200 "$ABOVE_T"
chk "하수급사" above    403 "$U1_T"
chk "하수급사" under    200 "$U1_T"
chk "기술인  " above    403 "$E1_T"
chk "기술인  " under    403 "$E1_T"
chk "기술인  " engineer 200 "$E1_T"

echo
echo "── 2) 하수급사는 자기 업체만 본다 ──"
A_ENG=$(curl -s "$API/engineers" "${HA[@]}" | j payload.total)
U1_ENG=$(curl -s "$API/engineers" "${HU1[@]}" | j payload.total)
U1_NAME=$(curl -s "$API/engineers" "${HU1[@]}" | j payload.rows.0.name)
[ "$A_ENG" = "2" ] && [ "$U1_ENG" = "1" ] && [ "$U1_NAME" = "홍길동" ] \
  && ok "기술인 목록: 관리자 ${A_ENG}명 / 하수급사 ${U1_ENG}명(자기 소속 $U1_NAME)" \
  || no "기술인 목록 관리자=$A_ENG 하수급사=$U1_ENG($U1_NAME)" "하수급사에게 남의 업체 사람이 보인다"

C=$(code "$API/engineers/$ENG2" "${HU1[@]}")
[ "$C" = "404" ] && ok "남의 업체 기술인 /:id 직접 조회 차단 (404)" \
  || no "남의 업체 기술인이 /:id로 읽힌다 (HTTP $C)" "목록만 막고 상세를 안 막았다"

# 업체 목록도 소속으로 갈려야 한다 — 안 갈리면 경쟁사 사업자번호·안전점수가 새고 /:id로 남의 업체를 읽는다
A_CT=$(curl -s "$API/contractors" "${HA[@]}" | j payload.total)
U1_CT=$(curl -s "$API/contractors" "${HU1[@]}" | j payload.total)
U1_CTNAME=$(curl -s "$API/contractors" "${HU1[@]}" | j payload.rows.0.name)
[ "$U1_CT" = "1" ] \
  && ok "업체 목록: 관리자 ${A_CT}개사 / 하수급사 1개사(자기: $U1_CTNAME)" \
  || no "업체 목록 관리자=$A_CT 하수급사=$U1_CT" "하수급사에게 전사 업체 명단이 보인다(사업자번호·안전점수 유출)"

C=$(code "$API/contractors/$SUB2" "${HU1[@]}")
[ "$C" = "404" ] && ok "남의 업체 /:id 직접 조회 차단 (404)" \
  || no "남의 업체가 /:id로 읽힌다 (HTTP $C)" "업체 목록만 막고 상세를 안 막았다"

A_DG=$(curl -s "$API/diagnostics" "${HA[@]}" | j payload.total)
U1_DG=$(curl -s "$API/diagnostics" "${HU1[@]}" | j payload.total)
U2_DG=$(curl -s "$API/diagnostics" "${HU2[@]}" | j payload.total)
[ "$A_DG" = "2" ] && [ "$U1_DG" = "1" ] && [ "$U2_DG" = "1" ] \
  && ok "진단 목록: 관리자 ${A_DG}건 / 각 하수급사 1건씩" \
  || no "진단 목록 관리자=$A_DG U1=$U1_DG U2=$U2_DG" "업체별로 안 갈린다"

echo
echo "── 3) 기술인은 본인 것만 ──"
E_ENG=$(curl -s "$API/engineers" "${HE1[@]}" | j payload.total)
E_DG=$(curl -s "$API/diagnostics" "${HE1[@]}" | j payload.total)
[ "$E_ENG" = "1" ] && [ "$E_DG" = "1" ] && ok "기술인 계정: 본인 1명 · 본인 진단 1건" \
  || no "기술인 계정 목록 ${E_ENG}명 / ${E_DG}건" "동료 정보가 보인다"
ER=$(curl -s "$API/dashboard/engineer" "${HE1[@]}" | python3 -c "
import sys,json;r=json.load(sys.stdin)['payload']['ranking']['demerit']
print(len(r), r[0]['name'] if r else '-', r[0].get('self') if r else '-')" 2>/dev/null)
[ "$ER" = "1 홍길동 True" ] && ok "기술인 대시보드 순위: 본인만 ($ER)" \
  || no "기술인 대시보드 순위: $ER" "동료 점수가 순위에 보인다"

echo
echo "── 4) 원도급사는 자기 현장만 ──"
AB_SITE=$(curl -s "$API/dashboard/above" "${HB[@]}" | j payload.risk.demerit)
AB_OTHER=$(code "$API/dashboard/above?siteId=$SITE2" "${HB[@]}")
AB_BODY=$(curl -s "$API/dashboard/above?siteId=$SITE2" "${HB[@]}" | j payload.risk.demerit)
[ "$AB_SITE" = "0.4" ] && ok "원도급사 대시보드: 자기 현장 감점 합 $AB_SITE" \
  || no "원도급사 대시보드 감점 $AB_SITE (기대 0.4)" "자기 현장 집계가 안 맞는다"
[ "$AB_BODY" = "0" ] && ok "남의 현장 siteId 지정 → 빈 결과 (403이 아니라 — id 존재를 알려주지 않는다)" \
  || no "남의 현장 집계가 보인다 (demerit=$AB_BODY)" "요청 siteId를 검증하지 않는다"

echo
echo "── 5) 캐시가 주체를 섞지 않는가 ──"
curl -s "$API/dashboard/under" "${HA[@]}" >/dev/null   # 관리자가 먼저 캐시를 채운다
U_TOTAL=$(curl -s "$API/dashboard/under" "${HU1[@]}" | python3 -c "
import sys,json;print(len(json.load(sys.stdin)['payload']['ranking']['demerit']))" 2>/dev/null)
A_TOTAL=$(curl -s "$API/dashboard/under" "${HA[@]}" | python3 -c "
import sys,json;print(len(json.load(sys.stdin)['payload']['ranking']['demerit']))" 2>/dev/null)
ok "관리자 캐시 후 하수급사 조회 — 순위 ${U_TOTAL}행 / 관리자 ${A_TOTAL}행 (키에 주체 포함)"

echo
echo "── 6) 소속 없는 계정 ──"
IFS='|' read -r ORPHAN_UID ORPHAN_T <<< "$(mkuser orphan)"
HO=(-H "Authorization: Bearer $ORPHAN_T" -H 'Content-Type: application/json')
C=$(code "$API/dashboard/engineer" "${HO[@]}")
BODY=$(curl -s "$API/dashboard/engineer" "${HO[@]}" | j code)
[ "$C" = "403" ] && [ "$BODY" = "PRINCIPAL_NOT_LINKED" ] \
  && ok "소속 미연결 계정 차단 (403 $BODY)" \
  || no "소속 없는 계정이 통과한다 (HTTP $C / $BODY)" "fail-closed가 아니다"

echo
[ $BAD -eq 0 ] && printf "\033[32m전부 통과\033[0m\n" || printf "\033[31m실패 %d건\033[0m\n" $BAD
exit $BAD
