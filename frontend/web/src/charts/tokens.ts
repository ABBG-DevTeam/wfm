import { DOC_FILL, RISK_FILL } from '@/domain/risk-colors';

/**
 * ══════════════════════════════════════════════════════════════════════════
 *  차트 색·형태 토큰
 * ══════════════════════════════════════════════════════════════════════════
 * **검증기를 통과한 값만 쓴다. 눈대중으로 색을 고르지 않는다.**
 *
 * ── 검증 기록 (dataviz validate_palette.js) ────────────────────────────────
 * 표면이 바뀌면 팔레트를 다시 검증해야 한다. 디자인 개편으로 표면이
 * `#fcfcfb/#1a1a19` → `#ffffff/#151b23`로 바뀌어 전부 재검증했다.
 *
 *  카테고리 3색, `--pairs all`:
 *    light `#1f6feb #d9542a #0f8f62` on #ffffff
 *      명도밴드 PASS · 채도 PASS · CVD ΔE 8.9(protan) PASS
 *      일반시야 ΔE 25.1 PASS · **대비 3색 모두 3:1 이상 PASS**
 *      → 이전 팔레트는 aqua가 2.82:1로 경고였다. 새 값으로 경고까지 없앴다.
 *    dark  `#4b93f8 #dd6135 #1a9e72` on #151b23 — 전 항목 PASS
 *
 *  순차 램프(순위 막대) — 순차는 CVD 쌍 검사 대상이 아니라 **명도 단조성**이
 *  기준이다. 직접 계산해 확인했다:
 *    light L: 0.657 → 0.071 (단조 하강 OK)
 *    dark  L: 0.071 → 0.657 (단조 상승 OK)
 *
 * ── 규칙 ──────────────────────────────────────────────────────────────────
 *  · 카테고리 색은 **고정 순서**로 배정한다. 계열이 늘어도 순환시키지 않는다
 *    (4번째부터 '기타'로 접는다).
 *  · **이중 축(dual axis) 금지.** 단위가 다르면 차트를 나눈다.
 *  · 상태색은 계열색으로 재사용하지 않는다. 강조색(azure)이 차가운 이유가 이것이다 —
 *    따뜻한 색은 전부 상태 전용으로 예약돼 있다.
 *  · 색은 **엔티티**를 따라간다. 필터로 계열 수가 바뀌어도 남은 계열의 색이 안 바뀌게.
 *  · 위험 5단계·서류 3색은 `domain/risk-colors.ts`가 단일 출처다. 여기서 복제하지 않고
 *    가져다 쓴다 — 두 벌이 되면 화면과 차트의 색이 갈라진다.
 * ══════════════════════════════════════════════════════════════════════════
 */

export type Mode = 'light' | 'dark';

/** 카테고리 팔레트 — 전 계열 쌍(all-pairs) 검증을 통과한 3색까지만. */
export const CATEGORICAL = {
  light: ['#1f6feb', '#d9542a', '#0f8f62'],
  dark: ['#4b93f8', '#dd6135', '#1a9e72'],
} as const;

/** 순차(magnitude) — 순위 막대처럼 크기만 나타낼 때. 단일 색조, 명도만 변한다. */
export const SEQUENTIAL_BLUE = {
  light: ['#bcd6fb', '#8fbaf8', '#639df4', '#3b82f0', '#1f6feb', '#1a5fd0', '#14479c'],
  dark: ['#14479c', '#1a5fd0', '#1f6feb', '#3b82f0', '#639df4', '#8fbaf8', '#bcd6fb'],
} as const;

/**
 * 상태색 — `risk-colors.ts`에서 가져온다(복제 금지).
 * 차트에서도 **항상 라벨과 함께** 쓴다.
 */
export const statusOf = (mode: Mode) => ({
  good: RISK_FILL[mode].good,
  warning: RISK_FILL[mode].caution,
  serious: RISK_FILL[mode].alert,
  critical: RISK_FILL[mode].danger,
  severe: RISK_FILL[mode].severe,
});

/** 위험 5단계 색 (순서 = good→severe) */
export const alertRamp = (mode: Mode) => [
  RISK_FILL[mode].good,
  RISK_FILL[mode].caution,
  RISK_FILL[mode].alert,
  RISK_FILL[mode].danger,
  RISK_FILL[mode].severe,
];

/** 서류 3색 */
export const docColors = (mode: Mode) => DOC_FILL[mode];

/**
 * 차트 크롬(축·격자·잉크) — 데이터보다 뒤로 물러나야 한다.
 * 표면값은 CSS 토큰(--card)과 **같은 값**이어야 한다. 다르면 도넛 조각 사이의
 * 2px 간격이 패널 배경과 어긋나 회색 테두리처럼 보인다.
 */
export const CHROME = {
  light: {
    surface: '#ffffff',
    textPrimary: '#10161d',
    textSecondary: '#5b6673',
    muted: '#8a94a1',
    grid: '#e3e7ed',
    axis: '#d3d9e1',
  },
  dark: {
    surface: '#151b23',
    textPrimary: '#e6edf3',
    textSecondary: '#8b97a5',
    muted: '#6d7886',
    grid: '#1d2530',
    axis: '#26303c',
  },
} as const;

export const palette = (mode: Mode) => ({
  categorical: CATEGORICAL[mode],
  sequential: SEQUENTIAL_BLUE[mode],
  chrome: CHROME[mode],
  status: statusOf(mode),
  alert: alertRamp(mode),
  doc: docColors(mode),
});

/**
 * 하위 호환 — 기존 화면이 `STATUS.good` / `ALERT_COLOR.critical` 형태로 참조한다.
 * 라이트 값을 기본으로 노출하되, **새 코드는 `palette(mode)`를 쓸 것**
 * (모드별 값이 달라야 다크에서 색이 죽지 않는다).
 */
export const STATUS = statusOf('light');
export const ALERT_COLOR = {
  normal: RISK_FILL.light.good,
  caution: RISK_FILL.light.caution,
  warning: RISK_FILL.light.caution,
  alert: RISK_FILL.light.alert,
  critical: RISK_FILL.light.danger,
} as const;
