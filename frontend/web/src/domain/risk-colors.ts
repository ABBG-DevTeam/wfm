/**
 * ══════════════════════════════════════════════════════════════════════════
 *  상태색 — 검증 기록과 원본 대비 변경 근거
 * ══════════════════════════════════════════════════════════════════════════
 *
 * **눈대중으로 고른 값이 없다.** 전부 dataviz `validate_palette.js`로
 * 각 모드의 실제 표면에 대고 확인했다 (light 카드 #ffffff / dark 패널 #151b23).
 *
 * ── 검증에서 드러난 원본의 문제 ────────────────────────────────────────────
 *
 * 원본 가디언의 위험 5단계는 `#57A740 #FFBA07 #F26D33 #C63434 #A31312`다.
 * 이 조합은 두 가지가 깨진다:
 *
 *  1) **위험(#C63434) ↔ 고위험(#A31312) 이 정상 시야로도 구분되지 않는다.**
 *     인접 쌍 ΔE 9.3 (기준 15). 색약이 아니어도 두 단계가 같은 색으로 보인다.
 *     이건 부차 인코딩으로 면제되지 않는 항목이다 → **고위험을 다시 잡았다**
 *     (와인 레드 #7B0D2B, ΔE 18.0).
 *
 *  2) **주의(#FFBA07)가 흰 배경에서 대비 1.71:1로 사실상 안 보인다.**
 *     막대 같은 큰 면적에서는 괜찮지만 배지·아이콘·얇은 마크로 쓰면 사라진다.
 *     → 잉크용 값을 따로 뒀다(#B07A00, 3:1 통과).
 *
 * ── 그리고 색으로 해결되지 않는 문제 ──────────────────────────────────────
 *
 * 녹→황→주→적 램프에 5단계를 넣으면 **적록색약(남성 약 8%)이 인접 단계를
 * 구분할 수 없다.** 여러 후보를 돌려 봤지만 warm 색상 공간이 너무 좁아
 * 인접 CVD ΔE 8을 넘기는 5색 조합이 존재하지 않는다. hex 조정으로 못 고친다.
 *
 * 그래서 **색을 보조 채널로 내렸다**:
 *   · 모든 단계 표시에 **라벨과 단계 번호(1~5)가 항상 붙는다**
 *   · 순서는 색이 아니라 번호와 위치가 전달한다
 *   · 색은 인지 속도를 돕는 중복 신호일 뿐, 유일한 신호가 아니다
 *
 * 이건 우회가 아니라 이 데이터에 맞는 올바른 인코딩이다.
 * 원본 색을 지운 게 아니라 **원본 색 + 읽을 수 있는 순서**로 만든 것이다.
 *
 * ── 두 벌로 나눈 이유 (FILL / INK) ────────────────────────────────────────
 *   FILL  큰 면적 — 막대 세그먼트, 배지 배경. 원본 색조를 최대한 지킨다.
 *   INK   작은 마크 — 글자, 아이콘, 2px 선, 점. 대비 3:1을 넘긴 값만.
 * 같은 색을 두 용도에 쓰면 한쪽이 반드시 깨진다.
 * ══════════════════════════════════════════════════════════════════════════
 */

import type { RiskLevel } from './codes';

export type Mode = 'light' | 'dark';

/** 위험 단계 순서 — 배열 위치가 곧 단계 번호(1~5)다. */
export const RISK_ORDER = ['good', 'caution', 'alert', 'danger', 'severe'] as const;

/**
 * 큰 면적용. light는 원본 값 그대로(고위험만 재배치),
 * dark는 어두운 표면에서 살아나도록 밝힌 변형.
 */
export const RISK_FILL: Record<Mode, Record<RiskLevel, string>> = {
  light: {
    good: '#57A740', // 원본
    caution: '#FFBA07', // 원본
    alert: '#F26D33', // 원본
    danger: '#C63434', // 원본
    severe: '#7B0D2B', // 원본 #A31312 → 위험과 ΔE 9.3(구분 불가)이라 재배치
  },
  dark: {
    good: '#5FBF48',
    caution: '#FFC93D',
    alert: '#FF9450',
    danger: '#F0605A',
    severe: '#E06A9B', // 다크에서 와인 레드는 배경에 묻힌다 → 자적 계열로
  },
};

/** 작은 마크용 — 전 값이 표면 대비 3:1을 통과했다(검증 완료). */
export const RISK_INK: Record<Mode, Record<RiskLevel, string>> = {
  light: {
    good: '#3F8E33',
    caution: '#B07A00', // 원본 #FFBA07은 흰 배경에서 1.71:1 — 글자로 쓸 수 없다
    alert: '#D2551A',
    danger: '#C63434',
    severe: '#7B0D2B',
  },
  dark: {
    good: '#5FBF48',
    caution: '#FFC93D',
    alert: '#FF9450',
    danger: '#F0605A',
    severe: '#E06A9B',
  },
};

/**
 * 서류 상태 3색 — 원본의 🔴🟡🟢.
 * 3단계라 5단계와 달리 CVD 분리가 성립한다(빨강↔초록 쌍이 인접하지 않게 배치).
 * 그래도 라벨은 항상 붙인다.
 */
export const DOC_FILL: Record<Mode, Record<string, string>> = {
  light: { action: '#C63434', renewal: '#FFBA07', normal: '#57A740' },
  dark: { action: '#F0605A', renewal: '#FFC93D', normal: '#5FBF48' },
};

export const DOC_INK: Record<Mode, Record<string, string>> = {
  light: { action: '#C63434', renewal: '#B07A00', normal: '#3F8E33' },
  dark: { action: '#F0605A', renewal: '#FFC93D', normal: '#5FBF48' },
};

/** 단계 번호 (1~5) — 색이 안 보이는 사람에게 순서를 전달하는 **주 채널**. */
export const riskStep = (level: RiskLevel): number => RISK_ORDER.indexOf(level) + 1;

/** 배지 배경/글자 조합 — 배경은 옅게, 글자는 잉크색으로. */
export function riskBadgeStyle(level: RiskLevel, mode: Mode) {
  return {
    backgroundColor: `${RISK_FILL[mode][level]}${mode === 'dark' ? '26' : '1f'}`,
    color: RISK_INK[mode][level],
    borderColor: `${RISK_INK[mode][level]}${mode === 'dark' ? '4d' : '33'}`,
  };
}

export function docBadgeStyle(status: string, mode: Mode) {
  const fill = DOC_FILL[mode][status] ?? RISK_FILL[mode].good;
  const ink = DOC_INK[mode][status] ?? RISK_INK[mode].good;
  return {
    backgroundColor: `${fill}${mode === 'dark' ? '26' : '1f'}`,
    color: ink,
    borderColor: `${ink}${mode === 'dark' ? '4d' : '33'}`,
  };
}
