import { useTranslation } from 'react-i18next';
import type { EChartsOption } from 'echarts';

import Chart, { categoryAxis, useChartMode, valueAxis } from '@/charts/Chart';
import { palette } from '@/charts/tokens';
import Widget, { DataTable, Stat } from '@/components/Widget';
import { PageHead, StatTile, EmptyState } from '@/components/ui/primitives';
import { AlertGauge } from './AlertGauge';
import { RankBars } from './RankBars';
import { RiskLevelBar } from './RiskLevelBar';
import { DocStatusChart } from './DocStatusChart';
import { DemeritBreakdown } from './DemeritBreakdown';
import type { DemeritBreakdown as BreakdownData } from './breakdown-data';
import { Panel } from '@/components/ui/primitives';
import { MACHINE_TYPES } from '../machine/machine';
import { useScope, siteIdOfScope, dashboardQuery } from '@/console/scope';
import { useOne } from '@/store/useList';
import { useCodeLabel } from '@/components/FilterSelect';

/**
 * 하수급사 대시보드 — 가디언 `/admin/underdashboard` (실 API).
 * 원도급사 화면과 같은 지표를 **자사 범위로 좁혀서** 본다.
 *
 * ⚠️ 원본 하단의 "감점 6축 분해"(경력·근속·연령·직위·요일·시간)는 아직 백엔드가
 * 집계하지 않아 뺐다 — 지어내지 않는다. 5개 축(연령·근속·직위·요일·시간)은 도출
 * 가능하므로 백엔드 집계가 붙으면 다시 넣는다(경력은 미저장이라 제외).
 */
interface Ranked { id: string; name: string; merit: number; demerit: number; score: number; grade: string }
interface UnderPayload {
  attendance: { days: string[]; worker: number[]; manager: number[]; engineer: number[] };
  machines: { total: number; byType: { type: string; count: number }[]; contractorCount: number };
  documents: { action: number; renewal: number; normal: number };
  committee: { quarter: number; attendanceRate: number; resolutions: number; processed: number }[];
  health: { focus: number; cardioHigh: number; findings: number };
  notices: { id: string; subject: string }[];
  ranking: { merit: Ranked[]; demerit: Ranked[]; total: Ranked[] };
  risk: { noAccidentDays: { current: number; target: number }; score: number; merit: number; demerit: number; quarterly: { quarter: number; merit: number; demerit: number }[] };
  monthly: { months: number[]; merit: number[]; demerit: number[] };
  breakdown: BreakdownData;
}

export default function UnderDashboard() {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const mode = useChartMode();
  const p = palette(mode);
  const [c1, c2, c3] = p.categorical;

  const { scope, options } = useScope();
  const siteId = siteIdOfScope(scope);
  const siteName = options.sites.find((s) => s.value === siteId)?.label ?? t('context.allSites');
  const { data, loading, errorCode, reload } = useOne<UnderPayload>(siteId ? `/dashboard/under?${dashboardQuery(scope)}` : null);

  if (!siteId) return <><PageHead title={t('nav.dashboardUnder')} subtitle={t('context.allSites')} /><EmptyState title={t('field.form.noSites')} hint={t('dashboard.pickSite')} /></>;
  if (loading) return <><PageHead title={t('nav.dashboardUnder')} subtitle={siteName} /><div className="grid grid-cols-1 gap-3 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="panel h-96 animate-pulse" />)}</div></>;
  if (errorCode || !data) return <><PageHead title={t('nav.dashboardUnder')} subtitle={siteName} /><EmptyState title={t('common.errorLoad')} hint={t('common.errorRetryHint')} action={<button onClick={reload} className="hover:bg-secondary rounded-lg border px-3 py-1.5 text-sm">{t('common.retry')}</button>} /></>;

  const { attendance, machines, documents, committee, health, notices, ranking, risk, monthly, breakdown } = data;
  const hasBreakdown = [breakdown.age, breakdown.tenure, breakdown.position, breakdown.weekday, breakdown.time].some((b) => b.some((x) => x.total > 0));
  const machineTypes = machines.byType.map((m) => ({ name: label(MACHINE_TYPES, m.type), count: m.count }));
  const monthLabels = monthly.months.map((m) => t(`month.${m}`));

  const attendanceOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'line' } },
    legend: { data: [t('dashboard.attendance.series.worker'), t('dashboard.attendance.series.engineer')] },
    xAxis: categoryAxis(mode, attendance.days),
    yAxis: valueAxis(mode, { name: t('common.unitOf.person') }),
    series: [
      lineSeries(t('dashboard.attendance.series.worker'), attendance.worker, c1),
      lineSeries(t('dashboard.attendance.series.engineer'), attendance.engineer, c3),
    ],
  };
  const quarterlyOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { data: [t('diagnostic.increase'), t('diagnostic.deducted')] },
    xAxis: categoryAxis(mode, risk.quarterly.map((q) => t(`quarter.${q.quarter}`))),
    yAxis: valueAxis(mode, { name: t('common.unitOf.point') }),
    series: [
      barSeries(t('diagnostic.increase'), risk.quarterly.map((q) => q.merit), c3),
      barSeries(t('diagnostic.deducted'), risk.quarterly.map((q) => q.demerit), c2),
    ],
  };
  const monthlyDemerit = singleBar(mode, monthLabels, monthly.demerit, c2, t('common.unitOf.point'));
  const last = (a: number[]) => a[a.length - 1] ?? 0;

  return (
    <>
      <PageHead title={t('nav.dashboardUnder')} subtitle={siteName} />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label={t('dashboard.risk.noAccidentDays')} value={risk.noAccidentDays.current} unit={t('common.unitOf.day')} hint={t('dashboard.kpi.ofTarget', { target: risk.noAccidentDays.target })} />
        <StatTile label={t('dashboard.attendance.todayTotal')} value={last(attendance.worker) + last(attendance.engineer)} unit={t('common.unitOf.person')} />
        <StatTile label={t('dashboard.documents.action')} value={documents.action} unit={t('common.unitOf.person')} tone={documents.action > 0 ? 'bad' : 'good'} to="/engineer?docStatus=action" />
        <StatTile label={t('dashboard.machine.title')} value={machines.total} unit={t('common.unitOf.unit')} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Widget title={t('dashboard.attendance.workerTitle')} table={<DataTable head={['', ...attendance.days]} rows={[[t('dashboard.attendance.series.worker'), ...attendance.worker], [t('dashboard.attendance.series.engineer'), ...attendance.engineer]]} />}>
            <Chart option={attendanceOption} mode={mode} height={240} ariaLabel={t('dashboard.attendance.workerTitle')} />
          </Widget>
          <Widget title={t('dashboard.machine.title')} subtitle={`${machines.total}${t('common.unitOf.machine')}`}>
            {machineTypes.length ? <RankBars mode={mode} unit={t('common.unitOf.machine')} items={machineTypes.map((m) => ({ name: m.name, value: m.count }))} /> : <Empty t={t} />}
          </Widget>
          <Widget title={t('dashboard.documents.title')} subtitle={t('dashboard.documents.clickHint')}>
            <DocStatusChart counts={{ action: documents.action, renewal: documents.renewal, normal: documents.normal }} />
          </Widget>
        </div>

        <div className="flex flex-col gap-4">
          <Widget title={t('dashboard.risk.title')} subtitle={siteName}>
            <div className="mb-4"><RiskLevelBar score={risk.score} /></div>
            <div className="grid grid-cols-2 gap-4">
              <AlertGauge mode={mode} label={t('dashboard.risk.noAccidentDays')} current={risk.noAccidentDays.current} target={risk.noAccidentDays.target} unit={t('common.unitOf.day')} />
              <dl className="grid grid-cols-1 gap-2 self-center">
                <Stat label={t('dashboard.risk.meritSum')} value={risk.merit} unit={t('common.unitOf.point')} tone="good" />
                <Stat label={t('dashboard.risk.demeritSum')} value={risk.demerit} unit={t('common.unitOf.point')} tone={risk.demerit > 0 ? 'warning' : 'good'} />
                <Stat label={t('dashboard.risk.scoreLabel')} value={risk.score} tone={risk.demerit > 0 ? 'critical' : 'good'} />
              </dl>
            </div>
          </Widget>
          <Widget title={t('dashboard.risk.quarterSummary')} subtitle={`${t('common.unit')}: ${t('common.unitOf.point')}`} table={<DataTable head={['', t('diagnostic.increase'), t('diagnostic.deducted')]} rows={risk.quarterly.map((q) => [t(`quarter.${q.quarter}`), q.merit, q.demerit])} />}>
            <Chart option={quarterlyOption} mode={mode} height={230} ariaLabel={t('dashboard.risk.quarterSummary')} />
          </Widget>
          <Widget title={t('dashboard.rank.demeritTitle')} subtitle={t('dashboard.rank.demeritSub')}>
            {ranking.demerit.length ? <RankBars mode={mode} tone="critical" unit={t('common.unitOf.point')} items={ranking.demerit.map((r) => ({ name: r.name, value: r.demerit }))} /> : <Empty t={t} />}
          </Widget>
        </div>

        <div className="flex flex-col gap-4">
          <Widget title={t('dashboard.notice.title')}>
            {notices.length ? <ul className="flex flex-col divide-y">{notices.slice(0, 5).map((n) => <li key={n.id} className="truncate py-1.5 text-xs first:pt-0 last:pb-0">{n.subject}</li>)}</ul> : <Empty t={t} />}
          </Widget>
          <Widget title={t('dashboard.health.title')}>
            <dl className="grid grid-cols-3 gap-3">
              <Stat label={t('dashboard.health.focus')} value={health.focus} unit={t('common.unitOf.person')} tone="warning" />
              <Stat label={t('dashboard.health.cardioHigh')} value={health.cardioHigh} unit={t('common.unitOf.person')} tone="critical" />
              <Stat label={t('dashboard.health.findings')} value={health.findings} unit={t('common.unitOf.person')} />
            </dl>
          </Widget>
          <Widget title={t('dashboard.committee.title')} subtitle={t('dashboard.committee.sub')}>
            <DataTable head={['', t('dashboard.committee.attendanceRate'), t('dashboard.committee.resolutions'), t('dashboard.committee.processed')]} rows={committee.map((q) => [t(`quarter.${q.quarter}`), q.attendanceRate, q.resolutions, q.processed])} />
          </Widget>
          <Widget title={t('dashboard.monthly.demeritTitle')} subtitle={t('dashboard.monthly.sub')} table={<DataTable head={['', ...monthLabels]} rows={[[t('common.score'), ...monthly.demerit]]} />}>
            <Chart option={monthlyDemerit} mode={mode} height={170} ariaLabel={t('dashboard.monthly.demeritTitle')} />
          </Widget>
        </div>
      </div>

      {/* ── 감점 6축 분해 (원본 E) — 누가·언제 감점을 받는가. 경력 축은 미저장이라 뺐다 ── */}
      <section className="mt-4">
        <Panel title={t('dashboard.breakdown.title')} padded={false}>
          <div className="p-4">
            {hasBreakdown ? (
              <DemeritBreakdown data={breakdown} />
            ) : (
              <p className="text-muted-foreground py-8 text-center text-xs">{t('common.noData')}</p>
            )}
          </div>
        </Panel>
      </section>
    </>
  );
}

function Empty({ t }: { t: (k: string) => string }) {
  return <p className="text-muted-foreground py-6 text-center text-xs">{t('common.noData')}</p>;
}
function lineSeries(name: string, data: number[], color: string) {
  return { name, type: 'line' as const, data, symbol: 'circle', symbolSize: 8, lineStyle: { width: 2, color }, itemStyle: { color } };
}
function barSeries(name: string, data: number[], color: string) {
  return { name, type: 'bar' as const, data, barMaxWidth: 18, itemStyle: { color, borderRadius: [4, 4, 0, 0] as [number, number, number, number] } };
}
function singleBar(mode: 'light' | 'dark', labels: string[], data: number[], color: string, unit: string): EChartsOption {
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { show: false },
    grid: { left: 8, right: 12, top: 12, bottom: 4, containLabel: true },
    xAxis: categoryAxis(mode, labels),
    yAxis: valueAxis(mode, { name: unit }),
    series: [{ type: 'bar', data, barMaxWidth: 22, itemStyle: { color, borderRadius: [4, 4, 0, 0] } }],
  };
}
