import type { ColumnOptions } from 'typeorm';

/**
 * ── numeric 컬럼을 JS number로 읽는 변환기 ────────────────────────────────
 * node-postgres는 `numeric`/`decimal`을 **문자열로** 돌려준다. 정밀도를 잃지 않으려는
 * 올바른 기본값이지만, 그대로 두면 도메인 계산이 조용히 망가진다:
 *
 *   point("0.2") * caseCount(3)  →  0.6000000000000001 (그나마 곱셈은 강제변환됨)
 *   point("0.2") + point("0.15") →  **"0.20.15"**  ← 문자열 접합
 *
 * 진단 배점이 소수(0.1~0.25)라 이 함정에 정확히 걸린다. 읽을 때 Number로 바꾼다.
 *
 * 쓸 때는 그대로 넘긴다 — pg가 number를 numeric으로 받아 준다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export function decimalColumn(precision: number, scale: number, nullable = false): ColumnOptions {
  return {
    type: 'numeric',
    precision,
    scale,
    nullable,
    default: nullable ? undefined : 0,
    transformer: {
      to: (value: number | null) => value,
      from: (value: string | null) => (value === null || value === undefined ? null : Number(value)),
    },
  };
}

/**
 * 소수 점수를 더할 때 쓰는 합산기.
 * 0.1 + 0.2 = 0.30000000000000004 — 부동소수 오차가 점수판에 그대로 노출된다.
 * 소수 2자리로 잘라 준다(배점 자체가 2자리라 정보 손실이 없다).
 */
export const sumPoints = (values: number[]): number =>
  Number(values.reduce((a, b) => a + b, 0).toFixed(2));

/** 배점 × 건수. 같은 이유로 2자리로 정규화한다. */
export const scoreOf = (point: number, caseCount: number): number =>
  Number((point * caseCount).toFixed(2));
