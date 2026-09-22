import { useEffect, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { CHROME, type Mode } from './tokens';

/** 현재 테마를 읽는다 — 차트는 다크 스텝을 **따로 골라** 쓴다(자동 반전이 아니다). */
export function useChartMode(): Mode {
  const [mode, setMode] = useState<Mode>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );
  useEffect(() => {
    const obs = new MutationObserver(() =>
      setMode(document.documentElement.classList.contains('dark') ? 'dark' : 'light'),
    );
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return mode;
}

/**
 * ── 공용 차트 래퍼 ────────────────────────────────────────────────────────
 * 모든 차트가 공유하는 기본값을 한 곳에 모았다. 개별 차트는 데이터와 형태만 신경 쓴다.
 *
 * 여기서 강제하는 것:
 *  - **얇은 마크**: 선 2px, 마커 8px 이상
 *  - **물러나는 축·격자**: 격자 hairline, 축선 연하게, 라벨은 muted 잉크
 *  - **호버 레이어 기본 제공**: 선/영역은 crosshair, 막대·점은 항목별 툴팁
 *  - **텍스트는 잉크 토큰**을 쓴다 — 값·라벨에 계열색을 쓰지 않는다
 *  - 라벨은 **선택적**으로만 (모든 점에 숫자를 붙이지 않는다)
 * ─────────────────────────────────────────────────────────────────────────
 */
export default function Chart({
  option,
  height = 220,
  mode,
  ariaLabel,
}: {
  option: EChartsOption;
  height?: number | string;
  mode: Mode;
  /** 스크린리더용 설명. 차트는 시각 정보라 반드시 텍스트 대안이 있어야 한다. */
  ariaLabel: string;
}) {
  const c = CHROME[mode];

  const base: EChartsOption = {
    // 배경은 카드가 담당한다 — 차트가 자기 배경을 그리면 카드와 미세하게 어긋난다
    backgroundColor: 'transparent',
    animationDuration: 300,
    textStyle: {
      fontFamily:
        'system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif',
      color: c.textSecondary,
    },
    /**
     * 범례가 위에 한 줄 있다고 보고 top을 비워 둔다.
     * ⚠️ 이 값이 작으면 범례가 첫 데이터 위에 겹친다 — 실제로 겹쳤다.
     */
    grid: { left: 8, right: 14, top: 34, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'item',
      backgroundColor: c.surface,
      borderColor: c.axis,
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: c.textPrimary, fontSize: 12 },
      // 손가락·마우스가 마크보다 크므로 히트 영역을 넉넉히 잡는다
      extraCssText: 'box-shadow:0 4px 16px rgba(0,0,0,.10);border-radius:8px;',
    },
    legend: {
      type: 'scroll',
      top: 0,
      /**
       * **오른쪽 정렬.** y축 단위 이름(`valueAxis({ name })`)이 좌상단에 놓이므로
       * 범례를 왼쪽에 두면 둘이 겹친다 — 실제로 `총 근로자`가 `명` 위에,
       * `Incidents`가 `pts` 위에 찍혔다. 축 이름은 왼쪽, 범례는 오른쪽으로 가른다.
       */
      right: 0,
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 14,
      icon: 'roundRect',
      // 범례 글자도 계열색이 아니라 잉크 토큰 (색은 옆의 마크가 나타낸다)
      textStyle: { color: c.textSecondary, fontSize: 11 },
    },
  };

  return (
    <div role="img" aria-label={ariaLabel}>
      <ReactECharts
        option={mergeOption(base, option)}
        style={{ height, width: '100%' }}
        opts={{ renderer: 'svg' }} // SVG: 고DPI에서 선명하고 텍스트가 접근성 트리에 남는다
        notMerge
      />
    </div>
  );
}

/**
 * ── base와 차트별 옵션을 **깊게** 병합한다 ────────────────────────────────
 * `{ ...base, ...option }`로 얕게 합치면, 차트가 `legend: { data: [...] }`만
 * 줘도 base의 `legend`(위치·크기·색)가 **통째로 날아간다.** 그러면 범례가
 * ECharts 기본 위치로 떨어져 **데이터 위에 겹쳐 그려진다** — 실제로 출역 추이와
 * 분기 요약 차트에서 범례가 마지막 데이터 점과 막대를 덮고 있었다.
 *
 * `grid`·`tooltip`·`textStyle`도 같은 함정이라 함께 깊게 합친다.
 * 배열(series, legend.data)은 덮어쓴다 — 합치면 계열이 중복된다.
 * ─────────────────────────────────────────────────────────────────────────
 */
const DEEP_KEYS = ['grid', 'legend', 'tooltip', 'textStyle'] as const;

function mergeOption(base: EChartsOption, option: EChartsOption): EChartsOption {
  const out: Record<string, unknown> = { ...base, ...option };
  for (const k of DEEP_KEYS) {
    const b = (base as Record<string, unknown>)[k];
    const o = (option as Record<string, unknown>)[k];
    if (b && o && !Array.isArray(b) && !Array.isArray(o)) {
      const merged: Record<string, unknown> = { ...(b as object), ...(o as object) };
      /**
       * 위치 키는 **짝을 지어 초기화**한다.
       * base가 `left: 0`인데 차트가 `right: 0`만 주면 둘 다 남고 ECharts는
       * `left`를 우선해 원하는 반대쪽에 붙는다. 한쪽을 지정하면 반대쪽을 지운다.
       */
      const oo = o as Record<string, unknown>;
      if ('right' in oo && !('left' in oo)) delete merged.left;
      if ('left' in oo && !('right' in oo)) delete merged.right;
      if ('bottom' in oo && !('top' in oo)) delete merged.top;
      if ('top' in oo && !('bottom' in oo)) delete merged.bottom;
      out[k] = merged;
    }
  }
  return out as EChartsOption;
}

/** 축 공통 스타일 — 카테고리(x) */
export const categoryAxis = (
  mode: Mode,
  data: string[],
  opts: { allLabels?: boolean; rotate?: number } = {},
) => {
  const c = CHROME[mode];
  return {
    type: 'category' as const,
    data,
    axisLine: { lineStyle: { color: c.axis } },
    axisTick: { show: false },
    axisLabel: {
      color: c.muted,
      fontSize: 11,
      /**
       * `allLabels`면 interval:0으로 **모든 라벨을 강제 표시**한다.
       * 기본값은 겹치면 조용히 생략하는데, 그러면 '준기공·조공'처럼 값이 0이거나
       * 이름이 긴 카테고리가 사라져 축이 거짓말을 한다. 카테고리가 적은 차트에만 켠다.
       * (라벨이 많은 시간대 차트는 끄고, 필요하면 rotate로 눕힌다.)
       */
      ...(opts.allLabels ? { interval: 0 } : {}),
      ...(opts.rotate ? { rotate: opts.rotate } : {}),
    },
  };
};

/** 축 공통 스타일 — 값(y). 격자만 남기고 축선은 지운다. */
export const valueAxis = (mode: Mode, opts: { name?: string; max?: number; minInterval?: number } = {}) => {
  const c = CHROME[mode];
  return {
    type: 'value' as const,
    name: opts.name,
    max: opts.max,
    minInterval: opts.minInterval,
    nameTextStyle: { color: c.muted, fontSize: 10, align: 'left' as const },
    splitLine: { lineStyle: { color: c.grid, width: 1 } },
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: c.muted, fontSize: 11 },
  };
};
