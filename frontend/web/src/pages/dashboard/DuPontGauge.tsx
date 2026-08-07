import type { EChartsOption } from 'echarts';
import { useTranslation } from 'react-i18next';

import Chart, { useChartMode } from '@/charts/Chart';
import { palette } from '@/charts/tokens';
import { RISK_FILL } from '@/domain/risk-colors';

/**
 * ── DuPont 안전문화 성숙도 (Bradley Curve) — 원본 F ───────────────────────
 * 원본 기술인 대시보드의 "최종 진단 등급". 개인의 안전 성숙도를 5단계로 본다.
 *
 * Bradley Curve는 안전문화가 성숙할수록 사고율이 떨어진다는 듀폰의 모델이다.
 * 5단계(낮음→높음):
 *   불안전한 상태 (Reactive)        — 본능에 맡김
 *   무의식적으로 지키는 (Dependent)  — 시키니까
 *   마지못해 지키는                  — 규정 있으니까
 *   스스로 지키는 (Independent)      — 스스로 판단
 *   상호개입의 안전 (Interdependent) — 서로 챙김
 *
 * ⚠️ **점수→단계 경계와 색은 원본 값을 못 뽑았다**(게이지 SVG 내부라 스크래핑 불가).
 * 20점 균등 구간으로 나누고 색은 위험 5단계 팔레트(검증됨)를 역방향으로 썼다 —
 * 낮은 성숙도가 위험색(적)이고 높은 성숙도가 양호색(녹)이다. 원본 경계가 확인되면
 * 이 배열만 고치면 된다.
 *
 * **색만으로 단계를 전달하지 않는다.** 게이지 아래 단계 이름을 항상 배지로 붙이고,
 * 색약 대응으로 단계 번호(1~5)도 함께 보인다.
 * ─────────────────────────────────────────────────────────────────────────
 */

/** 5단계 — 배열 순서 = 낮음(0)→높음(4). i18n 키 + 위험팔레트 역방향 색. */
export const BRADLEY_STAGES = [
  { key: 'grade.level.unsafe', risk: 'severe' as const }, // 불안전 = 가장 위험색
  { key: 'grade.level.reactive', risk: 'danger' as const },
  { key: 'grade.level.dependent', risk: 'alert' as const },
  { key: 'grade.level.independent', risk: 'caution' as const },
  { key: 'grade.level.interdependent', risk: 'good' as const }, // 상호개입 = 양호색
];

/** 점수(0~100) → 단계 인덱스. 20점 균등. */
export function bradleyStage(score: number): number {
  return Math.min(4, Math.max(0, Math.floor(score / 20)));
}

export function DuPontGauge({ score }: { score: number }) {
  const { t } = useTranslation();
  const mode = useChartMode();
  const c = palette(mode).chrome;
  const stageIdx = bradleyStage(score);
  const stage = BRADLEY_STAGES[stageIdx];
  const stageColor = RISK_FILL[mode][stage.risk];

  // 게이지 색 구간 — 5단계 각 20%씩, 위험팔레트 역방향
  const axisColors: [number, string][] = BRADLEY_STAGES.map((s, i) => [
    (i + 1) / 5,
    RISK_FILL[mode][s.risk],
  ]);

  const option: EChartsOption = {
    series: [
      {
        type: 'gauge',
        startAngle: 200,
        endAngle: -20,
        min: 0,
        max: 100,
        radius: '92%',
        center: ['50%', '68%'],
        progress: { show: false },
        axisLine: { lineStyle: { width: 14, color: axisColors } },
        pointer: {
          length: '58%',
          width: 4,
          itemStyle: { color: c.textPrimary },
        },
        anchor: { show: true, size: 8, itemStyle: { color: c.textPrimary } },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        // 중앙 숫자는 아래 HTML로 그린다(폰트·정렬 제어). 여기선 숨긴다.
        detail: { show: false },
        title: { show: false },
        data: [{ value: score }],
      },
    ],
  };

  return (
    <figure className="flex flex-col items-center gap-1">
      <div className="relative w-full" style={{ maxWidth: 240 }}>
        <Chart
          option={option}
          mode={mode}
          height={150}
          ariaLabel={`${t(stage.key)} · ${score}`}
        />
        {/* 중앙 점수 — 게이지 위에 겹쳐 얹는다 */}
        <div className="pointer-events-none absolute inset-x-0 bottom-2 flex flex-col items-center">
          <span className="text-hero font-bold leading-none tabular-nums">{score}</span>
        </div>
      </div>

      {/* 단계 배지 — 색만이 아니라 번호+이름 (색약 대응) */}
      <figcaption
        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold"
        style={{
          color: stageColor,
          borderColor: `${stageColor}55`,
          backgroundColor: `${stageColor}14`,
        }}
      >
        <span className="tabular-nums opacity-70">
          {stageIdx + 1}/5
        </span>
        {t(stage.key)}
      </figcaption>
    </figure>
  );
}

/**
 * Bradley Curve 5단계 범례.
 * 게이지만으로는 각 색이 무슨 단계인지 모른다 — 표처럼 나열해 매핑을 보인다.
 * 현재 단계는 굵게 강조.
 */
export function BradleyLegend({ score }: { score: number }) {
  const { t } = useTranslation();
  const mode = useChartMode();
  const current = bradleyStage(score);

  return (
    <ul className="flex flex-col gap-1">
      {/* 높은 단계가 위로 오게 역순 (상호개입 → 불안전) */}
      {[...BRADLEY_STAGES]
        .map((s, i) => ({ ...s, idx: i }))
        .reverse()
        .map((s) => {
          const active = s.idx === current;
          return (
            <li
              key={s.key}
              className={
                active
                  ? 'flex items-center gap-2 rounded-md bg-secondary/60 px-1.5 py-0.5'
                  : 'flex items-center gap-2 px-1.5 py-0.5'
              }
            >
              <span
                className="size-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: RISK_FILL[mode][s.risk] }}
                aria-hidden
              />
              <span
                className={
                  active
                    ? 'text-foreground text-2xs font-bold'
                    : 'text-muted-foreground text-2xs'
                }
              >
                {t(s.key)}
              </span>
              {active && (
                <span className="text-muted-foreground ml-auto text-2xs tabular-nums">
                  {t('dashboard.dupont.current')}
                </span>
              )}
            </li>
          );
        })}
    </ul>
  );
}
