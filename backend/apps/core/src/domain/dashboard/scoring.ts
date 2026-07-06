import { toRiskLevel, type RiskLevel, type SafetyGrade } from '@app/contracts';

/**
 * ── 채점 규칙 ─────────────────────────────────────────────────────────────
 * DB도 HTTP도 모르는 **순수 함수**로 둔다. 이 계산이 사람과 업체의 등급을 매기고,
 * 그 등급이 실제 계약·평가에 쓰인다. 테스트로 못을 박을 수 있어야 한다(scoring.spec.ts).
 *
 * ⚠️ **배점이 소수(0.1~0.25)라는 게 이 파일의 전제다.** 정수로 다루면 전부 0으로
 * 뭉개지고, 부동소수 그대로 더하면 0.1+0.2=0.30000000000000004가 화면에 나온다.
 * 모든 합산 결과를 소수 2자리로 정규화한다.
 * ─────────────────────────────────────────────────────────────────────────
 */

/** 진단 한 건이 점수에 기여하는 값 */
export interface ScoreInput {
  /** 가점이면 true */
  plus: boolean;
  /** 배점 × 건수 (이미 계산된 totalScore) */
  totalScore: number;
}

/** 소수 2자리 정규화 — 부동소수 오차가 점수판에 새는 걸 막는다 */
export const round2 = (n: number): number => Number(n.toFixed(2));

export interface ScoreSummary {
  merit: number;
  demerit: number;
  /** 순점수 = 가점 − 감점. 음수가 될 수 있다. */
  net: number;
}

/** 가점·감점을 갈라 합산한다. */
export function summarize(inputs: ScoreInput[]): ScoreSummary {
  let merit = 0;
  let demerit = 0;
  for (const i of inputs) {
    if (i.plus) merit += i.totalScore;
    else demerit += i.totalScore;
  }
  return { merit: round2(merit), demerit: round2(demerit), net: round2(merit - demerit) };
}

/**
 * ── 안전점수 (0~100) ──────────────────────────────────────────────────────
 * 기준점 100에서 감점을 빼고 가점을 더한다. 가디언이 실제로 쓰는 산식은 확보하지
 * 못해서 **가장 단순하고 설명 가능한 형태**를 골랐다 — 현장에서 "왜 82점이냐"는
 * 질문에 한 줄로 답할 수 있어야 한다.
 *
 * ⚠️ 원본 산식이 확인되면 이 함수 하나만 고치면 된다. 호출부는 안 바뀐다.
 */
export const BASE_SCORE = 100;

export function safetyScore(summary: ScoreSummary): number {
  return round2(clamp(BASE_SCORE + summary.merit - summary.demerit, 0, 100));
}

/**
 * ── 등급 (A~E) ────────────────────────────────────────────────────────────
 * 90↑ A / 80↑ B / 70↑ C / 60↑ D / 그 밖 E.
 * 경계는 "이상"이다 — 정확히 90점이면 A다. 이걸 "초과"로 두면 90점이 B가 되어
 * 현장에서 반드시 항의가 들어온다.
 */
export function safetyGrade(score: number): SafetyGrade {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'E';
}

/**
 * ── 위험도 (0~100, **높을수록 위험**) ─────────────────────────────────────
 * 안전점수와 방향이 반대다. 대시보드 경보 5단계가 이 값을 쓴다.
 * 두 값을 헷갈리면 안전한 현장이 빨갛게 뜬다.
 */
export function riskScore(summary: ScoreSummary): number {
  return round2(clamp(summary.demerit - summary.merit, 0, 100));
}

export function riskLevelOf(summary: ScoreSummary): RiskLevel {
  return toRiskLevel(riskScore(summary));
}

/**
 * 무재해 일수 — 기산일부터 오늘까지.
 * 기산일이 없으면 집계 시작 전이라는 뜻이므로 0.
 */
export function noAccidentDays(since: string | null, today: Date = new Date()): number {
  if (!since) return 0;
  const from = Date.parse(`${since}T00:00:00Z`);
  if (Number.isNaN(from)) return 0;
  const to = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.max(0, Math.floor((to - from) / 86_400_000));
}

/**
 * 달성률 % — 게이지 위젯용.
 * 목표가 0이면 0을 준다(0으로 나누면 Infinity가 화면에 뜬다).
 * 100%를 넘겨서 돌려준다 — 초과 달성을 100으로 깎으면 그 사실이 사라진다.
 * 게이지 눈금을 자르는 건 화면의 몫이다.
 */
export function achievement(current: number, target: number): number {
  if (target <= 0) return 0;
  return round2((current / target) * 100);
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
