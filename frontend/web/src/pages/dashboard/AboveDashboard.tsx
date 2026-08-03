import { Link } from 'react-router-dom';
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
import { MACHINE_TYPES } from '../machine/machine';
import { useScope, siteIdOfScope, dashboardQuery } from '@/console/scope';
import { useList, useOne } from '@/store/useList';
import { useCodeLabel } from '@/components/FilterSelect';

/**
 * 원도급사 대시보드 — 가디언 `/admin/dashboard` 재구축 (실 API).
 *
 * 3열 구성:
 *   좌 — 출역·건설기계 (현장에 지금 무엇이 들어와 있나)
 *   중 — 위험 경보·순위 (지금 얼마나 위험한가)
 *   우 — 서류·공지·보건·위원회·월간집계 (관리 항목)
 *
 * ⚠️ **원본 대시보드 일부 위젯은 우리 도메인에 데이터가 없다.**
 *  · 위험경보 "사고/규정/기타 유형별 9칸"·"유형별 분기추이" — 진단 항목을 유형으로 분류하는
 *    모델이 없다. 있는 값(가점/감점 합·위험점수·무재해)으로 대체했다.
 *  · "관리자 직위별 도넛" — 백엔드가 집계하지 않는다. 제거했다.
 *  없는 데이터를 지어내지 않는다 — 화면은 시스템이 실제로 아는 것만 보여준다.
 */
interface Ranked { id: string; name: string; self: boolean; merit: number; demerit: number; score: number; grade: string }
interface AbovePayload {
  attendance: { days: string[]; worker: number[]; manager: number[]; engineer: number[] };
  machines: { total: number; target: number; rate: number; contractorCount: number; byType: { type: string; count: number }[]; byContractor: { contractorId: string; count: number }[] };
  documents: { action: number; renewal: number; normal: number };
  committee: { quarter: number; attendanceRate: number; resolutions: number; processed: number }[];
  health: { focus: number; cardioHigh: number; findings: number };
  notices: { id: string; subject: string }[];
  ranking: { merit: Ranked[]; demerit: Ranked[]; total: Ranked[] };
  risk: { noAccidentDays: { current: number; target: number }; score: number; level: string; merit: number; demerit: number; quarterly: { quarter: number; merit: number; demerit: number }[] };
  monthly: { months: number[]; merit: number[]; demerit: number[] };
}

export default function AboveDashboard() {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const mode = useChartMode();
  const p = palette(mode);
  const [c1, c2, c3] = p.categorical;

  const { scope, options } = useScope();
  const siteId = siteIdOfScope(scope);
  const siteName = options.sites.find((s) => s.value === siteId)?.label ?? t('context.allSites');

  const { data, loading, errorCode, reload } = useOne<AbovePayload>(
    siteId ? `/dashboard/above?${dashboardQuery(scope)}` : null,
  );
  // 건설기계 업체별 이름 조인 — 행은 contractorId만 준다
  const { rows: contractors } = useList<{ id: string; name: string }>('/contractors');
  const cName = (id: string) => contractors.find((c) => c.id === id)?.name ?? '—';

  if (!siteId) {
    return (
      <>
        <PageHead title={t('nav.dashboardAbove')} subtitle={t('context.allSites')} />
        <EmptyState title={t('field.form.noSites')} hint={t('dashboard.pickSite')} />
      </>
    );
  }
  if (loading) {
    return (
      <>
        <PageHead title={t('nav.dashboardAbove')} subtitle={siteName} />
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="panel h-96 animate-pulse" />)}
        </div>
      </>
    );
  }
  if (errorCode || !data) {
    return (
      <>
        <PageHead title={t('nav.dashboardAbove')} subtitle={siteName} />
        <EmptyState title={t('common.errorLoad')} hint={t('common.errorRetryHint')} action={<button onClick={reload} className="hover:bg-secondary rounded-lg border px-3 py-1.5 text-sm">{t('common.retry')}</button>} />
      </>
    );
  }

  const { attendance, machines, documents, committee, health, notices, ranking, risk, monthly } = data;
  const machineTypes = machines.byType.map((m) => ({ name: label(MACHINE_TYPES, m.type), count: m.count }));

  // ── 출역: 3계열 선 그래프 ──
  const attendanceOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'line' } },
    legend: { data: [t('dashboard.attendance.series.worker'), t('dashboard.attendance.series.manager'), t('dashboard.attendance.series.engineer')] },
    xAxis: categoryAxis(mode, attendance.days),
    yAxis: valueAxis(mode, { name: t('common.unitOf.person') }),
    series: [
      lineSeries(t('dashboard.attendance.series.worker'), attendance.worker, c1),
      lineSeries(t('dashboard.attendance.series.manager'), attendance.manager, c2),
      lineSeries(t('dashboard.attendance.series.engineer'), attendance.engineer, c3),
    ],
  };

  // ── 건설기계: 종류별 레이더 ──
  const machineRadar: EChartsOption = {
    tooltip: { trigger: 'item' },
    legend: { show: false },
    radar: {
      indicator: machineTypes.map((m) => ({ name: m.name, max: Math.max(4, ...machineTypes.map((x) => x.count)) })),
      radius: '66%',
      axisName: { color: p.chrome.muted, fontSize: 10 },
      splitLine: { lineStyle: { color: p.chrome.grid } },
      splitArea: { show: false },
      axisLine: { lineStyle: { color: p.chrome.grid } },
    },
    series: [{
      type: 'radar',
      data: [{ value: machineTypes.map((m) => m.count), name: t('dashboard.machineRadar') }],
      lineStyle: { width: 2, color: c1 }, itemStyle: { color: c1 }, areaStyle: { opacity: 0.15, color: c1 }, symbolSize: 8,
    }],
  };

  // ── 지난 분기 요약: 가점/감점 (백엔드가 유형별을 계산하지 않아 부호별로) ──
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

  // ── 월간 안전활동 ──
  const monthLabels = monthly.months.map((m) => t(`month.${m}`));
  const monthlyMerit = singleBar(mode, monthLabels, monthly.merit, c3, t('common.unitOf.point'));
  const monthlyDemerit = singleBar(mode, monthLabels, monthly.demerit, c2, t('common.unitOf.point'));

  const last = (arr: number[]) => arr[arr.length - 1] ?? 0;
  const attendanceToday = last(attendance.worker) + last(attendance.manager) + last(attendance.engineer);

  return (
    <>
      <PageHead title={t('nav.dashboardAbove')} subtitle={siteName} />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
        <StatTile label={t('dashboard.risk.noAccidentDays')} value={risk.noAccidentDays.current} unit={t('common.unitOf.day')} hint={t('dashboard.kpi.ofTarget', { target: risk.noAccidentDays.target })} />
        <StatTile label={t('dashboard.attendance.todayTotal')} value={attendanceToday} unit={t('common.unitOf.person')} hint={t('dashboard.attendance.series.worker')} />
        <StatTile label={t('dashboard.documents.action')} value={documents.action} unit={t('common.unitOf.person')} tone={documents.action > 0 ? 'bad' : 'good'} hint={t('dashboard.documents.clickHint')} to="/engineer?docStatus=action" />
        <StatTile label={t('dashboard.machine.title')} value={machines.total} unit={t('common.unitOf.unit')} hint={machines.target ? t('dashboard.kpi.ofTarget', { target: machines.target }) : undefined} />
        <StatTile label={t('dashboard.health.findings')} value={health.findings} unit={t('common.unitOf.person')} tone={health.findings > 0 ? 'warn' : 'good'} hint={t('dashboard.health.title')} />
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* ══ 좌: 출역 · 건설기계 ══ */}
        <div className="flex flex-col gap-4">
          <Widget
            title={t('dashboard.attendance.workerTitle')}
            table={<DataTable head={['', ...attendance.days]} rows={[
              [t('dashboard.attendance.series.worker'), ...attendance.worker],
              [t('dashboard.attendance.series.manager'), ...attendance.manager],
              [t('dashboard.attendance.series.engineer'), ...attendance.engineer],
            ]} />}
          >
            <Chart option={attendanceOption} mode={mode} height={240} ariaLabel={t('dashboard.attendance.workerTitle')} />
          </Widget>

          <Widget
            title={t('dashboard.machine.title')}
            subtitle={machines.target ? t('dashboard.machine.targetVsCurrent', { target: machines.target, current: machines.total, rate: machines.rate }) : `${machines.total}${t('common.unitOf.machine')}`}
            table={<DataTable head={[t('dashboard.machine.title'), t('common.count')]} rows={machineTypes.map((m) => [m.name, m.count])} />}
          >
            {machineTypes.length ? (
              <Chart option={machineRadar} mode={mode} height={230} ariaLabel={t('dashboard.machine.title')} />
            ) : (
              <p className="text-muted-foreground py-8 text-center text-xs">{t('common.noData')}</p>
            )}
          </Widget>

          <Widget title={t('dashboard.machine.byContractor')} subtitle={`${machines.contractorCount}${t('common.unitOf.company')}`}>
            {machines.byContractor.length ? (
              <RankBars mode={mode} unit={t('common.unitOf.machine')} items={machines.byContractor.map((m) => ({ name: cName(m.contractorId), value: m.count }))} />
            ) : (
              <p className="text-muted-foreground py-6 text-center text-xs">{t('common.noData')}</p>
            )}
          </Widget>
        </div>

        {/* ══ 중: 위험 경보 · 순위 ══ */}
        <div className="flex flex-col gap-4">
          <Widget title={t('dashboard.risk.title')} subtitle={siteName}>
            <div className="mb-4"><RiskLevelBar score={risk.score} /></div>
            <div className="grid grid-cols-2 gap-4">
              <AlertGauge mode={mode} label={t('dashboard.risk.noAccidentDays')} current={risk.noAccidentDays.current} target={risk.noAccidentDays.target} unit={t('common.unitOf.day')} />
              {/* 유형별 9칸 대신 시스템이 실제 계산하는 값 — 가점 합·감점 합·위험점수 */}
              <dl className="grid grid-cols-1 gap-2 self-center">
                <Stat label={t('dashboard.risk.meritSum')} value={risk.merit} unit={t('common.unitOf.point')} tone="good" />
                <Stat label={t('dashboard.risk.demeritSum')} value={risk.demerit} unit={t('common.unitOf.point')} tone={risk.demerit > 0 ? 'warning' : 'good'} />
                <Stat label={t('dashboard.risk.scoreLabel')} value={risk.score} tone={risk.demerit > 0 ? 'critical' : 'good'} />
              </dl>
            </div>
          </Widget>

          <Widget
            title={t('dashboard.risk.quarterSummary')}
            subtitle={`${t('common.unit')}: ${t('common.unitOf.point')}`}
            table={<DataTable head={['', t('diagnostic.increase'), t('diagnostic.deducted')]} rows={risk.quarterly.map((q) => [t(`quarter.${q.quarter}`), q.merit, q.demerit])} />}
          >
            <Chart option={quarterlyOption} mode={mode} height={230} ariaLabel={t('dashboard.risk.quarterSummary')} />
          </Widget>

          <Widget title={t('dashboard.rank.meritTitle')} subtitle={t('dashboard.rank.meritSub')}>
            {ranking.merit.length ? <RankBars mode={mode} unit={t('common.unitOf.point')} items={ranking.merit.map((r) => ({ name: r.name, value: r.merit }))} /> : <Empty t={t} />}
          </Widget>

          <Widget title={t('dashboard.rank.demeritTitle')} subtitle={t('dashboard.rank.demeritSub')}>
            {ranking.demerit.length ? <RankBars mode={mode} unit={t('common.unitOf.point')} tone="critical" items={ranking.demerit.map((r) => ({ name: r.name, value: r.demerit }))} /> : <Empty t={t} />}
          </Widget>
        </div>

        {/* ══ 우: 서류 · 공지 · 보건 · 위원회 · 월간 ══ */}
        <div className="flex flex-col gap-4">
          <Widget title={t('dashboard.documents.title')} subtitle={t('dashboard.documents.clickHint')}>
            <DocStatusChart counts={{ action: documents.action, renewal: documents.renewal, normal: documents.normal }} />
          </Widget>

          <Widget title={t('dashboard.notice.title')} action={<Link to="/notice/under" className="text-muted-foreground hover:text-foreground text-[11px]">{t('common.more')}</Link>}>
            {notices.length ? (
              <ul className="flex flex-col divide-y">
                {notices.map((n) => <li key={n.id} className="truncate py-1.5 text-xs first:pt-0 last:pb-0">{n.subject}</li>)}
              </ul>
            ) : <Empty t={t} />}
          </Widget>

          <Widget title={t('dashboard.rank.totalTitle')} subtitle={t('dashboard.rank.totalSub')}>
            {ranking.total.length ? <RankBars mode={mode} unit={t('common.unitOf.point')} showGrade items={ranking.total.map((r) => ({ name: r.name, value: r.score, grade: r.grade as never }))} /> : <Empty t={t} />}
          </Widget>

          <Widget title={t('dashboard.health.title')}>
            <dl className="grid grid-cols-3 gap-3">
              <Stat label={t('dashboard.health.focus')} value={health.focus} unit={t('common.unitOf.person')} tone="warning" />
              <Stat label={t('dashboard.health.cardioHigh')} value={health.cardioHigh} unit={t('common.unitOf.person')} tone="critical" />
              <Stat label={t('dashboard.health.findings')} value={health.findings} unit={t('common.unitOf.person')} />
            </dl>
          </Widget>

          <Widget
            title={t('dashboard.committee.title')}
            subtitle={t('dashboard.committee.sub')}
            action={<Link to="/committee/update" className="text-muted-foreground hover:text-foreground text-[11px]">{t('common.edit')}</Link>}
          >
            <DataTable
              head={['', t('dashboard.committee.attendanceRate'), t('dashboard.committee.resolutions'), t('dashboard.committee.processed')]}
              rows={committee.map((q) => [t(`quarter.${q.quarter}`), q.attendanceRate, q.resolutions, q.processed])}
            />
          </Widget>

          <Widget title={t('dashboard.monthly.meritTitle')} subtitle={t('dashboard.monthly.sub')} table={<DataTable head={['', ...monthLabels]} rows={[[t('common.score'), ...monthly.merit]]} />}>
            <Chart option={monthlyMerit} mode={mode} height={170} ariaLabel={t('dashboard.monthly.meritTitle')} />
          </Widget>

          <Widget title={t('dashboard.monthly.demeritTitle')} subtitle={t('dashboard.monthly.sub')} table={<DataTable head={['', ...monthLabels]} rows={[[t('common.score'), ...monthly.demerit]]} />}>
            <Chart option={monthlyDemerit} mode={mode} height={170} ariaLabel={t('dashboard.monthly.demeritTitle')} />
          </Widget>
        </div>
      </div>
    </>
  );
}

function Empty({ t }: { t: (k: string) => string }) {
  return <p className="text-muted-foreground py-6 text-center text-xs">{t('common.noData')}</p>;
}

// ── 마크 스펙 (dataviz) ──
function lineSeries(name: string, data: number[], color: string) {
  return { name, type: 'line' as const, data, smooth: false, symbol: 'circle', symbolSize: 8, lineStyle: { width: 2, color }, itemStyle: { color }, emphasis: { focus: 'series' as const } };
}
function barSeries(name: string, data: number[], color: string) {
  return { name, type: 'bar' as const, data, barMaxWidth: 18, itemStyle: { color, borderRadius: [4, 4, 0, 0] as [number, number, number, number] }, emphasis: { focus: 'series' as const } };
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
