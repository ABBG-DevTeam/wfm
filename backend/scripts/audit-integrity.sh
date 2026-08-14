#!/usr/bin/env bash
set -uo pipefail
API=http://localhost:8085/api/v1
BAD=0
hole(){ printf "  \033[31m구멍\033[0m %s\n      %s\n" "$1" "$2"; BAD=$((BAD+1)); }
safe(){ printf "  \033[32m막힘\033[0m %s\n" "$1"; }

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

j(){ python3 -c "import sys,json
d=json.load(sys.stdin); v=d
for k in '$1'.split('.'):
    v = v[int(k)] if k.isdigit() else (v.get(k) if isinstance(v,dict) else None)
    if v is None: break
print(v if v is not None else '')" 2>/dev/null; }

mkorg(){ # $1=이름 → 토큰 출력
  local E="aud$1$(date +%s%N)@wfm.test"
  curl -s -X POST $API/auth/signup -H 'Content-Type: application/json' \
    -d "{\"orgName\":\"$1\",\"email\":\"$E\",\"password\":\"Passw0rd!23\"}" >/dev/null
  curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
    -d "{\"email\":\"$E\",\"password\":\"Passw0rd!23\"}" | j payload.accessToken
}

TA=$(mkorg A); HA=(-H "Authorization: Bearer $TA" -H 'Content-Type: application/json')
TB=$(mkorg B); HB=(-H "Authorization: Bearer $TB" -H 'Content-Type: application/json')

# ── 조직 A 세팅 ──
EVM=$(curl -s -X POST $API/evaluations "${HA[@]}" -d '{"name":"감점표","pointType":"minus"}' | j payload.id)
EVP=$(curl -s -X POST $API/evaluations "${HA[@]}" -d '{"name":"가점표","pointType":"plus"}' | j payload.id)
curl -s -X PUT $API/evaluations/$EVM/items "${HA[@]}" -d '{"classes":[{"name":"보호구"}],"items":[]}' >/dev/null
CM=$(curl -s $API/evaluations/$EVM "${HA[@]}" | j payload.classes.0.id)
curl -s -X PUT $API/evaluations/$EVM/items "${HA[@]}" -d "{\"classes\":[{\"id\":\"$CM\",\"name\":\"보호구\"}],\"items\":[{\"classId\":\"$CM\",\"no\":1,\"name\":\"안전모 미착용\",\"point\":0.2}]}" >/dev/null
ITEM_MINUS=$(curl -s $API/evaluations/$EVM "${HA[@]}" | j payload.items.0.id)

curl -s -X PUT $API/evaluations/$EVP/items "${HA[@]}" -d '{"classes":[{"name":"작업중지권"}],"items":[]}' >/dev/null
CP=$(curl -s $API/evaluations/$EVP "${HA[@]}" | j payload.classes.0.id)
curl -s -X PUT $API/evaluations/$EVP/items "${HA[@]}" -d "{\"classes\":[{\"id\":\"$CP\",\"name\":\"작업중지권\"}],\"items\":[{\"classId\":\"$CP\",\"no\":1,\"name\":\"작업중지권 행사\",\"point\":0.25}]}" >/dev/null
ITEM_PLUS=$(curl -s $API/evaluations/$EVP "${HA[@]}" | j payload.items.0.id)

# 두 번째 감점표 — 이 현장에 **배정되지 않은** 표
EVX=$(curl -s -X POST $API/evaluations "${HA[@]}" -d '{"name":"딴현장 감점표","pointType":"minus"}' | j payload.id)
curl -s -X PUT $API/evaluations/$EVX/items "${HA[@]}" -d '{"classes":[{"name":"딴분류"}],"items":[]}' >/dev/null
CX=$(curl -s $API/evaluations/$EVX "${HA[@]}" | j payload.classes.0.id)
curl -s -X PUT $API/evaluations/$EVX/items "${HA[@]}" -d "{\"classes\":[{\"id\":\"$CX\",\"name\":\"딴분류\"}],\"items\":[{\"classId\":\"$CX\",\"no\":1,\"name\":\"엉뚱한 항목\",\"point\":99}]}" >/dev/null
ITEM_UNASSIGNED=$(curl -s $API/evaluations/$EVX "${HA[@]}" | j payload.items.0.id)

SITE=$(curl -s -X POST $API/sites "${HA[@]}" -d "{\"code\":\"A-1\",\"name\":\"A현장\",\"startDate\":\"2026-01-01\",\"evaluationPlusId\":\"$EVP\",\"evaluationMinusId\":\"$EVM\"}" | j payload.id)
SUB=$(curl -s -X POST $API/contractors "${HA[@]}" -d '{"type":"under","name":"A업체","businessNo":"111-11-11111"}' | j payload.id)
ENG=$(curl -s -X POST $API/engineers "${HA[@]}" -d "{\"name\":\"A기술인\",\"contractorId\":\"$SUB\",\"siteId\":\"$SITE\"}" | j payload.id)

# ── 조직 B 세팅 (교차 테넌트 검증용) ──
SITE_B=$(curl -s -X POST $API/sites "${HB[@]}" -d '{"code":"B-1","name":"B현장","startDate":"2026-01-01"}' | j payload.id)
SUB_B=$(curl -s -X POST $API/contractors "${HB[@]}" -d '{"type":"under","name":"B업체","businessNo":"222-22-22222"}' | j payload.id)
ENG_B=$(curl -s -X POST $API/engineers "${HB[@]}" -d "{\"name\":\"B기술인\",\"siteId\":\"$SITE_B\"}" | j payload.id)

echo "════ 무결성 감사 ════"

echo "── A. 진단 등록의 참조 검증 ──"
R=$(curl -s -X POST $API/diagnostics "${HA[@]}" -d "{\"evlStatus\":\"IND_MINUS\",\"siteId\":\"$SITE\",\"contractorId\":\"$SUB\",\"engineerId\":\"$ENG\",\"itemId\":\"$ITEM_UNASSIGNED\",\"caseCount\":1,\"detectedAt\":\"2026-07-26T10:00:00Z\"}")
S=$(echo "$R" | j payload.totalScore)
[ -n "$S" ] && hole "현장에 배정 안 된 평가표의 항목으로 진단 등록됨 (총점 $S)" \
  "lookup은 배정표만 주는데 create는 검증하지 않는다 — 화면을 우회하면 아무 배점이나 쓸 수 있다" \
  || safe "미배정 평가표 항목 차단"

R=$(curl -s -X POST $API/diagnostics "${HA[@]}" -d "{\"evlStatus\":\"IND_PLUS\",\"siteId\":\"$SITE\",\"contractorId\":\"$SUB\",\"engineerId\":\"$ENG\",\"itemId\":\"$ITEM_MINUS\",\"caseCount\":1,\"detectedAt\":\"2026-07-26T10:00:00Z\"}")
S=$(echo "$R" | j payload.id)
[ -n "$S" ] && hole "가점 진단(IND_PLUS)에 **감점표** 항목을 붙일 수 있다" \
  "부호가 뒤집힌 점수가 가점으로 집계된다" || safe "가/감점 부호 불일치 차단"

R=$(curl -s -X POST $API/diagnostics "${HA[@]}" -d "{\"evlStatus\":\"IND_MINUS\",\"siteId\":\"$SITE_B\",\"contractorId\":\"$SUB_B\",\"engineerId\":\"$ENG_B\",\"itemId\":\"$ITEM_MINUS\",\"caseCount\":1,\"detectedAt\":\"2026-07-26T10:00:00Z\"}")
S=$(echo "$R" | j payload.id)
[ -n "$S" ] && hole "**다른 조직의 현장·업체·기술인 id로 진단이 등록된다**" \
  "행은 A조직 소유로 저장되고 B의 id를 가리킨다 — 양쪽 화면 어디에도 안 보이는 유령 데이터" \
  || safe "교차 테넌트 참조 차단"

echo "── B. 반려 후 재상신 ──"
D=$(curl -s -X POST $API/diagnostics "${HA[@]}" -d "{\"evlStatus\":\"IND_MINUS\",\"siteId\":\"$SITE\",\"contractorId\":\"$SUB\",\"engineerId\":\"$ENG\",\"itemId\":\"$ITEM_MINUS\",\"caseCount\":1,\"detectedAt\":\"2026-07-26T10:00:00Z\"}" | j payload.id)
curl -s -X POST $API/diagnostics/$D/decision "${HA[@]}" -d '{"status":"rejected","reason":"오등록"}' >/dev/null
UP=$(curl -s -X PATCH $API/diagnostics/$D "${HA[@]}" -d '{"caseCount":2}')
AFTER=$(echo "$UP" | j payload.approval)
RE=$(curl -s -o /dev/null -w '%{http_code}' -X POST $API/diagnostics/$D/decision "${HA[@]}" -d '{"status":"approved"}')
[ "$AFTER" = "rejected" ] && [ "$RE" = "409" ] && hole "반려된 진단이 **영구 사망**한다" \
  "수정해도 상태가 rejected 그대로고, rejected→approved 전이가 없어 되살릴 방법이 없다" \
  || safe "반려 후 재상신 가능 (수정 시 $AFTER)"

echo "── C. 평가표 분류 삭제 ──"
D2=$(curl -s -X POST $API/diagnostics "${HA[@]}" -d "{\"evlStatus\":\"COM_MINUS\",\"siteId\":\"$SITE\",\"contractorId\":\"$SUB\",\"itemId\":\"$ITEM_MINUS\",\"caseCount\":1,\"detectedAt\":\"2026-07-26T10:00:00Z\"}" | j payload.id)
curl -s -X POST $API/diagnostics/$D2/decision "${HA[@]}" -d '{"status":"approved"}' >/dev/null
DEL=$(curl -s -X PUT $API/evaluations/$EVM/items "${HA[@]}" -d '{"classes":[],"items":[]}')
LEFT=$(curl -s $API/evaluations/$EVM "${HA[@]}" | python3 -c "import sys,json;d=json.load(sys.stdin)['payload'];print(len(d['classes']),len(d['items']))" 2>/dev/null)
STILL=$(curl -s $API/diagnostics/$D2 "${HA[@]}" | j payload.className)
echo "      분류/항목 남은 수: $LEFT · 진단의 분류명 스냅샷: '$STILL'"
CLSGONE=$(echo "$LEFT" | cut -d' ' -f1)
[ "$CLSGONE" = "0" ] && hole "**승인된 진단이 참조하는 분류가 그냥 삭제된다**" \
  "항목은 비활성화로 보호했는데 분류는 보호가 없다 — classId가 고아가 된다" \
  || safe "사용 중 분류 보호됨"

echo "── D. 건설기계 업체 수 ──"
for i in $(seq 1 12); do
  C=$(curl -s -X POST $API/contractors "${HA[@]}" -d "{\"type\":\"under\",\"name\":\"기계사$i\",\"businessNo\":\"9$i-99-9999$i\"}" | j payload.id)
  curl -s -X POST $API/machines "${HA[@]}" -d "{\"siteId\":\"$SITE\",\"type\":\"crane\",\"contractorId\":\"$C\"}" >/dev/null
done
MC=$(curl -s "$API/dashboard/above?siteId=$SITE" "${HA[@]}" | j payload.machines.contractorCount)
MT=$(curl -s "$API/dashboard/above?siteId=$SITE" "${HA[@]}" | j payload.machines.total)
if [ "${MC:-}" != "12" ]; then
  hole "장비 보유 업체 수가 잘린다 (실제 12개사인데 ${MC:-?})" "byContractor를 limit 10으로 자른 뒤 그 길이를 세면 항상 최대 10이 된다"
else
  safe "업체 수 정확 (${MC}개사 / 장비 ${MT:-?}대)"
fi

echo "── E. 출역 추이의 빈 날짜 ──"
curl -s -X POST $API/attendances "${HA[@]}" -d "{\"siteId\":\"$SITE\",\"workDate\":\"$(date -u -v-6d +%Y-%m-%d 2>/dev/null || date -u -d '6 days ago' +%Y-%m-%d)\",\"rows\":[{\"group\":\"worker\",\"male\":100}]}" >/dev/null
curl -s -X POST $API/attendances "${HA[@]}" -d "{\"siteId\":\"$SITE\",\"workDate\":\"$(date -u +%Y-%m-%d)\",\"rows\":[{\"group\":\"worker\",\"male\":120}]}" >/dev/null
DAYS=$(curl -s "$API/dashboard/above?siteId=$SITE" "${HA[@]}" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['payload']['attendance']['days']))" 2>/dev/null)
if [ "${DAYS:-0}" != "7" ]; then
  hole "출역 추이가 데이터 있는 날만 돌려준다 (7일 구간인데 ${DAYS:-0}개)" "6일 떨어진 두 점이 붙어 보여 추세가 왜곡된다"
else
  safe "출역 추이 7일 전부 채움"
fi

echo "── F. 소속 미연결 계정은 아무것도 못 본다 (fail-closed) ──"
# 소속(업체·기술인)이 연결되지 않은 계정 — 계정 설정이 덜 끝난 상태.
# 통과시키면 전사 데이터가 새므로 **전부 거부**해야 한다.
# (소속별 범위 검증은 scripts/audit-principal.sh 담당)
MEM="mem$(date +%s%N)@wfm.test"
curl -s -X POST $API/members "${HA[@]}" -d "{\"email\":\"$MEM\",\"password\":\"Passw0rd!23\",\"role\":\"member\"}" >/dev/null
TM=$(curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d "{\"email\":\"$MEM\",\"password\":\"Passw0rd!23\"}" | j payload.accessToken)
HM=(-H "Authorization: Bearer $TM" -H 'Content-Type: application/json')

for path in "dashboard/above" "dashboard/under" "dashboard/engineer" "engineers" "diagnostics" "machines" "attendances"; do
  C=$(curl -s -o /dev/null -w '%{http_code}' "$API/$path" "${HM[@]}")
  if [ "$C" != "403" ]; then
    hole "소속 미연결 계정이 /$path 접근 가능 (HTTP $C)" "fail-closed가 아니다 — 소속 없는 계정에 데이터가 샌다"
  else
    safe "소속 미연결 계정 차단 (/$path)"
  fi
done

CODE=$(curl -s "$API/dashboard/above" "${HM[@]}" | j code)
if [ "$CODE" = "PRINCIPAL_NOT_LINKED" ]; then
  safe "거부 사유가 명확하다 ($CODE) — 관리자가 무엇을 해야 할지 알 수 있다"
else
  hole "거부 사유가 불명확하다 ($CODE)" "PRINCIPAL_NOT_LINKED여야 원인을 알 수 있다"
fi

echo
printf "발견한 구멍: \033[31m%d개\033[0m\n" $BAD
