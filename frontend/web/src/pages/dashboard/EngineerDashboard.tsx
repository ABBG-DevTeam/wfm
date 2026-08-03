import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EChartsOption } from 'echarts';

import Chart, { categoryAxis, useChartMode, valueAxis } from '@/charts/Chart';
import { palette } from '@/charts/tokens';
import Widget, { DataTable, Stat } from '@/components/Widget';
import { PageHead, StatTile, EmptyState } from '@/components/ui/primitives';
import { RankBars } from './RankBars';
import { BradleyLegend, DuPontGauge } from './DuPontGauge';
import { GradeRankBar } from './GradeTrend';
import { useScope, siteIdOfScope, dashboardQuery } from '@/console/scope';
import { useList, useOne } from '@/store/useList';
import { useCodeLabel } from '@/components/FilterSelect';
import { DUTIES, DOC_STATUSES } from '@/domain/codes';

/**
 * 기술인 대시보드 — 가디언 `/admin/engineerdashboard` (실 API).
 * 관리자가 **개인 한 명을 열어 보는** 화면 — 상단에서 기술인을 고르면 그 사람의
 * 신상·점수·DuPont 안전문화 등급·분기추이·서류를 본다.
 *
 * 개인 상세는 `GET /dashboard/engineer?engineerId=`, 소속 내 순위는 같은 엔드포인트의
 * 집계(engineerId 없이). 경력연수·보건 상세는 백엔드에 아직 없어 뺐다.
 */
interface EngRow { id: string; name: string }
interface Ranked { id: string; name: string; merit: number; demerit: number; score: number; grade: string; self: boolean }
interface Detail {
  profile: { name: string; affiliation: string | null; duty: string; position: string; birthDate: string | null; phone: string | null; bloodRh: string | null; bloodType: string | null; startDate: string | null };
  score: { merit: number; demerit: number; totalScore: number; grade: string; rank: number | null; rankTotal: number };
  quarterly: { quarter: number; merit: number; demerit: number }[];
  docEvaluation: { status: string; missing: string[]; expired: string[]; expiring: string[] };
  docStatus: string;
}
interface Aggregate { ranking: { merit: Ranked[]; demerit: Ranked[] }; byDuty: { duty: string; count: number }[] }

export default function EngineerDashboard() {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const mode = useChartMode();
  const p = palette(mode);
  const [c2, c3] = [p.categorical[1], p.categorical[2]];

  const { scope } = useScope();
  const siteId = siteIdOfScope(scope);

  const { rows: engineers, loading: engLoading, errorCode: engError, reload: engReload } = useList<EngRow>('/engineers', { siteId });
  const [engineerId, setEngineerId] = useState('');
  useEffect(() => { setEngineerId((prev) => (prev && engineers.some((e) => e.id === prev) ? prev : engineers[0]?.id ?? '')); }, [engineers]);

  const { data: agg } = useOne<Aggregate>(siteId ? `/dashboard/engineer?${dashboardQuery(scope)}` : null);
  const { data: detailWrap, loading } = useOne<{ detail: Detail | null }>(
    siteId && engineerId ? `/dashboard/engineer?${dashboardQuery(scope)}&engineerId=${engineerId}` : null,
  );
  const d = detailWrap?.detail ?? null;

  if (!siteId) return <><PageHead title={t('nav.dashboardEngineer')} /><EmptyState title={t('field.form.noSites')} hint={t('dashboard.pickSite')} /></>;
  // 기술인 목록 조회 실패를 "데이터 없음"으로 삼키면 안 된다 — 재시도 가능한 에러로 구분한다
  if (engError) return <><PageHead title={t('nav.dashboardEngineer')} /><EmptyState title={t('common.errorLoad')} hint={t('common.errorRetryHint')} action={<button onClick={engReload} className="hover:bg-secondary rounded-lg border px-3 py-1.5 text-sm">{t('common.retry')}</button>} /></>;

  const selector = (
    <select value={engineerId} onChange={(e) => setEngineerId(e.target.value)} className="bg-card focus:border-ring focus:ring-ring/15 h-9 rounded-lg border px-3 text-sm outline-none focus:ring-2">
      {engineers.length === 0 && <option value="">{t('common.noData')}</option>}
      {engineers.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
    </select>
  );

  const quarterlyOption: EChartsOption | null = d && {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { data: [t('diagnostic.increase'), t('diagnostic.deducted')] },
    xAxis: categoryAxis(mode, d.quarterly.map((q) => t(`quarter.${q.quarter}`))),
    yAxis: valueAxis(mode, { name: t('common.unitOf.point') }),
    series: [
      { name: t('diagnostic.increase'), type: 'bar', data: d.quarterly.map((q) => q.merit), barMaxWidth: 20, itemStyle: { color: c3, borderRadius: [4, 4, 0, 0] } },
      { name: t('diagnostic.deducted'), type: 'bar', data: d.quarterly.map((q) => q.demerit), barMaxWidth: 20, itemStyle: { color: c2, borderRadius: [4, 4, 0, 0] } },
    ],
  };

  return (
    <>
      <PageHead title={t('nav.dashboardEngineer')} actions={selector} />

      {engLoading ? (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="panel h-80 animate-pulse" />)}</div>
      ) : engineers.length === 0 ? (
        <EmptyState title={t('common.noData')} hint={t('engineer.form.guide')} />
      ) : loading || !d ? (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="panel h-80 animate-pulse" />)}</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
          {/* 좌: 신상·서류 */}
          <div className="flex flex-col gap-4">
            <Widget title={t('nav.engineer')}>
              <div className="mb-3 flex items-baseline gap-2">
                <span className="text-xl font-bold">{d.profile.name}</span>
                <span className="text-muted-foreground text-xs">
                  {[d.profile.affiliation, t(`code.duty.${d.profile.duty}`), t(`code.position.${d.profile.position}`)].filter(Boolean).join(' · ')}
                </span>
              </div>
              <DataTable
                head={['', '']}
                rows={[
                  [t('engineer.columns.birthDate'), d.profile.birthDate ?? '—'],
                  [t('engineer.columns.phone'), d.profile.phone ?? '—'],
                  [t('engineer.detail.bloodType'), [d.profile.bloodRh, d.profile.bloodType].filter(Boolean).join(' ') || '—'],
                  [t('engineer.form.startDate'), d.profile.startDate ?? '—'],
                ]}
              />
            </Widget>

            <Widget title={t('engineer.columns.documents')} subtitle={label(DOC_STATUSES, d.docStatus)}>
              <dl className="grid grid-cols-2 gap-3">
                <Stat label={t('code.docStatus.action')} value={d.docEvaluation.missing.length + d.docEvaluation.expired.length} unit={t('common.unitOf.case')} tone={(d.docEvaluation.missing.length + d.docEvaluation.expired.length) > 0 ? 'critical' : 'good'} />
                <Stat label={t('code.docStatus.renewal')} value={d.docEvaluation.expiring.length} unit={t('common.unitOf.case')} tone={d.docEvaluation.expiring.length > 0 ? 'warning' : 'good'} />
              </dl>
              {(d.docEvaluation.missing.length > 0 || d.docEvaluation.expired.length > 0) && (
                <ul className="mt-3 flex flex-col gap-1 border-t border-border-subtle pt-2">
                  {[...d.docEvaluation.missing, ...d.docEvaluation.expired].slice(0, 6).map((n) => (
                    <li key={n} className="text-destructive text-xs">• {n}</li>
                  ))}
                </ul>
              )}
            </Widget>
          </div>

          {/* 중: DuPont · 분기추이 */}
          <div className="flex flex-col gap-4">
            <Widget title={t('dashboard.dupont.title')} subtitle={t('dashboard.dupont.sub')}>
              <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1.3fr_1fr]">
                <DuPontGauge score={d.score.totalScore} />
                <BradleyLegend score={d.score.totalScore} />
              </div>
              <dl className="mt-4 grid grid-cols-4 gap-3 border-t border-border-subtle pt-3">
                <Stat label={t('engineer.columns.grade')} value={d.score.grade} />
                <Stat label={t('diagnostic.columns.merit')} value={`+${d.score.merit}`} unit={t('common.unitOf.point')} tone="good" />
                <Stat label={t('diagnostic.columns.demerit')} value={`−${d.score.demerit}`} unit={t('common.unitOf.point')} tone="critical" />
                <Stat label={t('dashboard.rank.title')} value={d.score.rank ? `${d.score.rank}/${d.score.rankTotal}` : '—'} />
              </dl>
            </Widget>

            <Widget title={t('dashboard.risk.quarterSummary')} subtitle={`${t('common.unit')}: ${t('common.unitOf.point')}`} table={<DataTable head={['', t('diagnostic.increase'), t('diagnostic.deducted')]} rows={d.quarterly.map((q) => [t(`quarter.${q.quarter}`), q.merit, q.demerit])} />}>
              {quarterlyOption && <Chart option={quarterlyOption} mode={mode} height={240} ariaLabel={t('dashboard.risk.quarterSummary')} />}
            </Widget>

            <Widget title={t('dashboard.gradeRank.title')} subtitle={t('dashboard.gradeRank.sub')}>
              <GradeRankBar score={d.score.totalScore} />
            </Widget>
          </div>

          {/* 우: 소속 내 순위 · 직무 분포 */}
          <div className="flex flex-col gap-4">
            <Widget title={t('dashboard.rank.demeritTitle')} subtitle={t('dashboard.rank.demeritSub')}>
              {agg && agg.ranking.demerit.length ? (
                <RankBars mode={mode} tone="critical" unit={t('common.unitOf.point')} items={agg.ranking.demerit.map((r) => ({ name: r.name, value: r.demerit }))} />
              ) : <p className="text-muted-foreground py-6 text-center text-xs">{t('common.noData')}</p>}
            </Widget>

            <Widget title={t('dashboard.rank.meritTitle')} subtitle={t('dashboard.rank.meritSub')}>
              {agg && agg.ranking.merit.length ? (
                <RankBars mode={mode} unit={t('common.unitOf.point')} items={agg.ranking.merit.map((r) => ({ name: r.name, value: r.merit }))} />
              ) : <p className="text-muted-foreground py-6 text-center text-xs">{t('common.noData')}</p>}
            </Widget>

            <Widget title={t('dashboard.byDuty.title')}>
              {agg && agg.byDuty.length ? (
                <RankBars mode={mode} unit={t('common.unitOf.person')} items={agg.byDuty.map((r) => ({ name: label(DUTIES, r.duty), value: r.count }))} />
              ) : <p className="text-muted-foreground py-6 text-center text-xs">{t('common.noData')}</p>}
            </Widget>
          </div>
        </div>
      )}
    </>
  );
}
