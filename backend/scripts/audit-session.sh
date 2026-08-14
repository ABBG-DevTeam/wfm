#!/usr/bin/env bash
# ── 세션 감사 ────────────────────────────────────────────────────────────
# 로그인 → 갱신(회전) → 재사용 감지 → 로그아웃 순으로 실제 게이트웨이를 찔러 본다.
# 단위 테스트는 SessionService만 보지만, 여기서 깨지는 건 대개 그 바깥이다 —
# 쿠키 속성(HttpOnly·경로), 본문에 리프레시가 새는지, 리프레시가 Bearer로 통하는지.
#
# 사용: bash scripts/audit-session.sh [이메일] [비번]   (컨테이너가 떠 있어야 한다)
# ⚠️ 로그인을 4회 한다 — auth 라우트는 IP당 1분 10회다. 연달아 두 번 돌리면 429가 나고
#    그건 제품 결함이 아니다(60초 기다릴 것).
set -u
B=http://localhost:8085/api/v1
J='Content-Type: application/json'
JAR=$(mktemp)
EMAIL=${1:-logintest1785231355@wfm.test}
PW=${2:-'Passw0rd!23'}

pass() { printf '  \033[32m통과\033[0m %s\n' "$1"; }
fail() { printf '  \033[31m실패\033[0m %s\n' "$1"; FAILED=$((FAILED+1)); }
FAILED=0

echo "════ 세션(리프레시) 검증 ════"

# 1) 로그인 — 액세스는 본문, 리프레시는 httpOnly 쿠키
LOGIN=$(curl -s -c "$JAR" -X POST "$B/auth/login" -H "$J" -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\"}")
AT=$(echo "$LOGIN" | python3 -c 'import sys,json;print(json.load(sys.stdin)["payload"].get("accessToken",""))')
[ -n "$AT" ] && pass "로그인 — 액세스 토큰 발급" || fail "로그인"
echo "$LOGIN" | grep -q refreshToken && fail "본문에 리프레시 토큰이 노출된다" || pass "리프레시 토큰이 본문에 없다(쿠키 전용)"
grep -q 'wfm.rt' "$JAR" && pass "리프레시 쿠키 저장됨" || fail "리프레시 쿠키 없음"
grep -q 'HttpOnly_' "$JAR" && pass "쿠키가 HttpOnly" || fail "쿠키가 HttpOnly가 아니다"
grep -q '/api/v1/auth' "$JAR" && pass "쿠키 경로가 /api/v1/auth로 좁혀짐" || fail "쿠키 경로가 넓다"

# 액세스 토큰 수명 확인 (15분)
EXPIN=$(python3 - "$AT" <<'PY'
import sys, json, base64
p = sys.argv[1].split('.')[1]
p += '=' * (-len(p) % 4)
c = json.loads(base64.urlsafe_b64decode(p))
print(c['exp'] - c['iat'])
PY
)
[ "$EXPIN" = "900" ] && pass "액세스 토큰 15분(900초)" || fail "액세스 토큰 수명 $EXPIN초"

# 2) 액세스 토큰으로 보호 자원 조회
CODE=$(curl -s -o /dev/null -w '%{http_code}' "$B/sites?size=1" -H "Authorization: Bearer $AT")
[ "$CODE" = "200" ] && pass "액세스 토큰으로 조회 200" || fail "조회 $CODE"

# 3) 갱신 — 쿠키만으로 새 액세스 + 새 리프레시(회전)
OLD_RT=$(grep wfm.rt "$JAR" | awk '{print $NF}')
REFRESH=$(curl -s -b "$JAR" -c "$JAR" -X POST "$B/auth/refresh")
AT2=$(echo "$REFRESH" | python3 -c 'import sys,json;print(json.load(sys.stdin)["payload"].get("accessToken",""))')
NEW_RT=$(grep wfm.rt "$JAR" | awk '{print $NF}')
# 같은 초에 갱신하면 payload(iat 포함)가 같아 토큰 문자열도 같다 — 유효성으로 판정한다
[ -n "$AT2" ] && pass "갱신 — 새 액세스 토큰 발급" || fail "갱신"
[ "$NEW_RT" != "$OLD_RT" ] && pass "리프레시가 회전됨(값이 바뀜)" || fail "리프레시가 그대로다"
CODE=$(curl -s -o /dev/null -w '%{http_code}' "$B/sites?size=1" -H "Authorization: Bearer $AT2")
[ "$CODE" = "200" ] && pass "새 액세스 토큰으로 조회 200" || fail "새 토큰 조회 $CODE"

# 4) 재사용 감지 — 이미 쓴 리프레시로 갱신 시도
REUSE=$(curl -s -X POST "$B/auth/refresh" -H "Cookie: wfm.rt=$OLD_RT")
echo "$REUSE" | grep -q AUTH_SESSION_REVOKED && pass "재사용 감지 → AUTH_SESSION_REVOKED" \
  || fail "재사용이 감지되지 않음: $(echo "$REUSE" | head -c 120)"
# 재사용이 감지되면 그 사용자의 **모든** 세션이 죽는다 → 방금 회전한 쿠키도 무효
AFTER=$(curl -s -b "$JAR" -X POST "$B/auth/refresh")
echo "$AFTER" | grep -qE 'AUTH_SESSION_REVOKED|AUTH_REFRESH' && pass "재사용 감지 후 전 세션 폐기 확인" \
  || fail "재사용 후에도 갱신이 된다: $(echo "$AFTER" | head -c 120)"

# 5) 다시 로그인 → 로그아웃 → 그 쿠키로는 갱신 불가
JAR2=$(mktemp)
curl -s -c "$JAR2" -X POST "$B/auth/login" -H "$J" -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\"}" > /dev/null
LOGOUT=$(curl -s -b "$JAR2" -c "$JAR2" -X POST "$B/auth/logout")
echo "$LOGOUT" | grep -q '"revoked":1' && pass "로그아웃 — 서버 세션 폐기" || fail "로그아웃: $(echo "$LOGOUT" | head -c 120)"
AFTER_LOGOUT=$(curl -s -b "$JAR2" -X POST "$B/auth/refresh")
echo "$AFTER_LOGOUT" | grep -qE 'AUTH_SESSION_REVOKED|AUTH_REFRESH_REQUIRED|AUTH_REFRESH_INVALID' \
  && pass "로그아웃 후 갱신 차단" || fail "로그아웃 후에도 갱신됨: $(echo "$AFTER_LOGOUT" | head -c 120)"

# 6) 리프레시 토큰을 Bearer로 쓰는 시도 차단 (로그아웃 전 쿠키 값 재사용)
JAR3=$(mktemp)
curl -s -c "$JAR3" -X POST "$B/auth/login" -H "$J" -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\"}" > /dev/null
RT3=$(grep wfm.rt "$JAR3" | awk '{print $NF}')
BODY=$(curl -s "$B/sites?size=1" -H "Authorization: Bearer $RT3")
echo "$BODY" | grep -q AUTH_TOKEN_INVALID && pass "리프레시를 Bearer로 쓰면 401" || fail "리프레시가 Bearer로 통했다"

# 7) Redis에 세션이 실제로 있는지
SESSIONS=$(docker exec wfm-db-redis-1 redis-cli --scan --pattern 'session:*' 2>/dev/null | tr -d '\r' | grep -c . || true)
[ "$SESSIONS" -gt 0 ] && pass "Redis에 세션 키 ${SESSIONS}개" || fail "Redis에 세션 키가 없다(인메모리 폴백?)"
KEY=$(docker exec wfm-db-redis-1 redis-cli --scan --pattern 'session:*' 2>/dev/null | tr -d '\r' | head -1)
TTL=$(docker exec wfm-db-redis-1 redis-cli TTL "$KEY" 2>/dev/null | tr -d '\r')
[ "${TTL:-0}" -gt 1000000 ] && pass "세션 TTL ${TTL}초(14일)" || fail "세션 TTL=${TTL}"

echo
[ "$FAILED" = "0" ] && echo -e "실패: \033[32m0개\033[0m" || echo -e "실패: \033[31m${FAILED}개\033[0m"
rm -f "$JAR" "$JAR2" "$JAR3"
exit $FAILED
