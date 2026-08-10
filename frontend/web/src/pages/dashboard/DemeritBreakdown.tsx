import type { EChartsOption } from 'echarts';
import { useTranslation } from 'react-i18next';

import Chart, { categoryAxis, useChartMode, valueAxis } from '@/charts/Chart';
import { palette } from '@/charts/tokens';
import Widget, { DataTable } from '@/components/Widget';
import type { AvgBucket, CountBucket, DemeritBreakdown } from './breakdown-data';

/**
 * ── 하수급사 감점 6종 분해 (원본 E) ───────────────────────────────────────
 * 원본은 감점을 여섯 축으로 쪼갠다. "누가·언제 감점을 받는가"를 보는 자리다.
 *
 * 차트 형태는 원본을 그대로 따랐다(재확인):
 *   경력·근속·연령 → 가로 막대. 순서 있는 구간이라 세로보다 가로가 읽기 쉽다.
 *   직위          → 세로 막대. 구간이 아니라 분류라서.
 *   요일·시간      → 꺾은선. 시간 흐름이라 선이 맞다.
 *
 * 색은 카드별로 파랑/주황/초록(검증 팔레트). 카드가 6개라 한 화면에서 서로
 * 구분돼야 하고, 각 색은 **엔티티(그 축)**를 나타낸다.
 *
 * ⚠️ **총 건수를 막대로, 월평균은 끝 라벨로** 보여준다. 원본은 두 계열을
 * 겹쳐 그리는데 월평균=총÷10이라 크기차가 10배라 월평균 막대가 안 보인다.
 * 값 두 개를 다 담되 유령 막대를 만들지 않는 쪽을 택했다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export function DemeritBreakdown({ data }: { data: DemeritBreakdown }) {
  const { t } = useTranslation();
  const mode = useChartMode();
  const p = palette(mode);

  const [cBlue, cOrange, cGreen] = p.categorical;

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      <AvgBarWidget
        title={t('dashboard.breakdown.byCareer')}
        buckets={data.career}
        color={cBlue}
        mode={mode}
      />
      <AvgBarWidget
        title={t('dashboard.breakdown.byTenure')}
        buckets={data.tenure}
        color={cOrange}
        mode={mode}
      />
      <AvgBarWidget
        title={t('dashboard.breakdown.byAge')}
        buckets={data.age}
        color={cGreen}
        mode={mode}
      />
      <CountBarWidget
        title={t('dashboard.breakdown.byPosition')}
        buckets={data.position}
        color={cBlue}
        mode={mode}
      />
      <LineWidget
        title={t('dashboard.breakdown.byWeekday')}
        buckets={data.weekday}
        color={cOrange}
        mode={mode}
      />
      <LineWidget
        title={t('dashboard.breakdown.byTime')}
        buckets={data.time}
        color={cGreen}
        mode={mode}
        rawLabel
      />
    </div>
  );
}

/** 축에 데이터가 없을 때(예: 경력은 미저장이라 항상 빈다) — 빈 차트 대신 안내. */
function BreakdownEmpty({ title }: { title: string }) {
  const { t } = useTranslation();
  return (
    <Widget title={title}>
      <p className="text-muted-foreground py-8 text-center text-xs">{t('common.noData')}</p>
    </Widget>
  );
}

/** 가로 막대 — 총 건수. 막대 끝에 총 건수, 우측에 월평균을 직접 라벨로. */
function AvgBarWidget({
  title,
  buckets,
  color,
  mode,
}: {
  title: string;
  buckets: AvgBucket[];
  color: string;
  mode: 'light' | 'dark';
}) {
  const { t } = useTranslation();
  const c = palette(mode).chrome;
  if (buckets.length === 0) return <BreakdownEmpty title={title} />;
  const labels = buckets.map((b) => t(b.labelKey));
  const totals = buckets.map((b) => b.total);
  const maxTotal = Math.max(1, ...totals);

  const option: EChartsOption = {
    grid: { left: 8, right: 44, top: 8, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const arr = params as unknown as { dataIndex: number }[];
        const b = buckets[arr[0].dataIndex];
        return `${t(b.labelKey)}<br/>${t('dashboard.breakdown.total')}: <b>${b.total}</b><br/>${t('dashboard.breakdown.monthlyAvg')}: <b>${b.monthlyAvg}</b>`;
      },
    },
    xAxis: { ...valueAxis(mode), max: maxTotal },
    // 첫 버킷이 위로 오게 뒤집는다 (원본과 같은 순서)
    yAxis: { ...categoryAxis(mode, [...labels].reverse()), type: 'category' },
    series: [
      {
        type: 'bar',
        data: [...totals].reverse(),
        barWidth: 10,
        itemStyle: { color, borderRadius: [0, 3, 3, 0] },
        // 막대 끝 라벨 = 총 건수 + 월평균 (원본의 두 계열을 한 라벨로)
        label: {
          show: true,
          position: 'right',
          color: c.textSecondary,
          fontSize: 10,
          formatter: (pr) => {
            const b = [...buckets].reverse()[(pr as { dataIndex: number }).dataIndex];
            return b && b.total > 0 ? `${b.total}` : '';
          },
        },
      },
    ],
  };

  return (
    <Widget
      title={title}
      subtitle={t('dashboard.breakdown.total')}
      table={
        <DataTable
          head={[title, t('dashboard.breakdown.total'), t('dashboard.breakdown.monthlyAvg')]}
          rows={buckets.map((b) => [t(b.labelKey), b.total, b.monthlyAvg])}
        />
      }
    >
      <Chart option={option} mode={mode} height={168} ariaLabel={title} />
    </Widget>
  );
}

/** 세로 막대 — 직위별. */
function CountBarWidget({
  title,
  buckets,
  color,
  mode,
}: {
  title: string;
  buckets: CountBucket[];
  color: string;
  mode: 'light' | 'dark';
}) {
  const { t } = useTranslation();
  const c = palette(mode).chrome;
  if (buckets.length === 0) return <BreakdownEmpty title={title} />;
  const labels = buckets.map((b) => t(b.labelKey));

  const option: EChartsOption = {
    grid: { left: 8, right: 12, top: 16, bottom: 8, containLabel: true },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: categoryAxis(mode, labels, { allLabels: true, rotate: 22 }),
    yAxis: valueAxis(mode, { minInterval: 1 }),
    series: [
      {
        type: 'bar',
        data: buckets.map((b) => b.total),
        barWidth: '52%',
        itemStyle: { color, borderRadius: [3, 3, 0, 0] },
        label: {
          show: true,
          position: 'top',
          color: c.textSecondary,
          fontSize: 10,
          formatter: (pr) => {
            const v = Number((pr as { value: number }).value);
            return v > 0 ? `${v}` : '';
          },
        },
      },
    ],
  };

  return (
    <Widget
      title={title}
      table={
        <DataTable
          head={[title, t('dashboard.breakdown.cases', { n: '' }).trim()]}
          rows={buckets.map((b) => [t(b.labelKey), b.total])}
        />
      }
    >
      <Chart option={option} mode={mode} height={168} ariaLabel={title} />
    </Widget>
  );
}

/** 꺾은선 — 요일·시간. rawLabel이면 라벨을 번역하지 않고 그대로(시각 HH:MM). */
function LineWidget({
  title,
  buckets,
  color,
  mode,
  rawLabel,
}: {
  title: string;
  buckets: CountBucket[];
  color: string;
  mode: 'light' | 'dark';
  rawLabel?: boolean;
}) {
  const { t } = useTranslation();
  if (buckets.length === 0) return <BreakdownEmpty title={title} />;
  const labels = buckets.map((b) => (rawLabel ? b.labelKey : t(b.labelKey)));

  const option: EChartsOption = {
    grid: { left: 8, right: 14, top: 16, bottom: 4, containLabel: true },
    tooltip: { trigger: 'axis' },
    xAxis: { ...categoryAxis(mode, labels, rawLabel ? { rotate: 40 } : { allLabels: true }), boundaryGap: false },
    yAxis: valueAxis(mode, { minInterval: 1 }),
    series: [
      {
        type: 'line',
        data: buckets.map((b) => b.total),
        smooth: false,
        symbol: 'circle',
        symbolSize: 7,
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: { color, opacity: 0.08 },
      },
    ],
  };

  return (
    <Widget
      title={title}
      table={
        <DataTable
          head={[title, t('dashboard.breakdown.cases', { n: '' }).trim()]}
          rows={buckets.map((b) => [rawLabel ? b.labelKey : t(b.labelKey), b.total])}
        />
      }
    >
      <Chart option={option} mode={mode} height={168} ariaLabel={title} />
    </Widget>
  );
}
