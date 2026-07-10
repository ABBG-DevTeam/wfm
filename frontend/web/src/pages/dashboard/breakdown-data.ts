/**
 * ── 하수급사 감점 6축 분해 — 타입 정의 ────────────────────────────────────
 * "누가·언제 감점을 받는가"를 축별로 쪼갠 응답 형태.
 * 실데이터는 백엔드 `GET /dashboard/under`의 `breakdown`이 준다
 * (dashboard.service.ts `demeritBreakdown`). 축 = 경력·근속·연령·직위·요일·시간.
 *
 * ⚠️ **경력(career)은 engineer에 총 경력연수를 저장하지 않아 못 만든다** — 항상 빈 배열이다.
 * 나머지 5축은 진단(IND_MINUS)×기술인 조인으로 집계한다.
 *
 * 화면(DemeritBreakdown.tsx):
 *   경력·근속·연령 → 가로 막대(총 건수) + 월평균을 끝 라벨로
 *   직위          → 세로 막대
 *   요일·시간      → 꺾은선 + 마커
 * ─────────────────────────────────────────────────────────────────────────
 */

/** 총·월평균이 함께 오는 축 (경력·근속·연령) */
export interface AvgBucket {
  labelKey: string; // i18n 키
  total: number;
  monthlyAvg: number;
}

/** 총 건수만 오는 축 (직위·요일·시간) */
export interface CountBucket {
  labelKey: string;
  total: number;
}

/** 6축 분해 한 벌 */
export interface DemeritBreakdown {
  operationMonths: number;
  career: AvgBucket[];
  tenure: AvgBucket[];
  age: AvgBucket[];
  position: CountBucket[];
  weekday: CountBucket[];
  time: CountBucket[];
}
