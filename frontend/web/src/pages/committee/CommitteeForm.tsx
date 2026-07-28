import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { Banner, FormActions, FormHeader, FormSection } from '@/components/form';
import { useScope, siteIdOfScope } from '@/console/scope';
import { flash } from '@/store/store';
import { useList } from '@/store/useList';
import { api, ApiError } from '@/api';
import { cn } from '@/lib/utils';

/**
 * 산업안전보건위원회 개최 실적 수정 (실 API) — 원본 `/admin/committee/update`.
 * 분기별 지표 3개(위원참석률 %, 의결건수, 처리건수)를 4분기 표로 편집한다.
 * 이행률은 처리/의결로 계산되므로 입력받지 않는다.
 *
 * ⚠️ **분기마다 개별 upsert다** (`POST /committees`, 유니크 = 현장·연도·분기).
 * 출역과 같은 이유 — 같은 분기 재입력은 정정이지 추가가 아니다. 배치 저장 API가 없어
 * 개최한 분기만 각각 POST하고, **개최 → 미개최로 끈 분기는 DELETE**한다(안 연 회의 실적을 지운다).
 *
 * ⚠️ 대상 현장은 **상단 컨텍스트바에서 고른 현장**이다. 현장이 없으면 저장할 수 없다.
 * ─────────────────────────────────────────────────────────────────────────
 */
interface CommitteeRow {
  id: string;
  quarter: number;
  attendanceRate: number;
  resolutions: number;
  processed: number;
}
interface QuarterForm {
  quarter: number;
  id?: string; // 기존 기록 id — 미개최로 끄면 이걸로 DELETE
  held: boolean;
  attendanceRate: number;
  resolutions: number;
  processed: number;
}

const blank = (): QuarterForm[] =>
  [1, 2, 3, 4].map((q) => ({ quarter: q, held: false, attendanceRate: 0, resolutions: 0, processed: 0 }));

export default function CommitteeForm() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { scope, options } = useScope();
  const siteId = siteIdOfScope(scope);
  const year = new Date().getFullYear();
  const siteLabel = options.sites.find((s) => s.value === siteId)?.label ?? '';

  const { rows: existing, loading } = useList<CommitteeRow>('/committees', { siteId, year });

  const [rows, setRows] = useState<QuarterForm[]>(blank);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // 서버 기록으로 4분기 표를 채운다 — 기록이 있는 분기가 '개최'다
  useEffect(() => {
    setRows([1, 2, 3, 4].map((q) => {
      const hit = existing.find((r) => r.quarter === q);
      return hit
        ? { quarter: q, id: hit.id, held: true, attendanceRate: hit.attendanceRate, resolutions: hit.resolutions, processed: hit.processed }
        : { quarter: q, held: false, attendanceRate: 0, resolutions: 0, processed: 0 };
    }));
  }, [existing]);

  const num = (v: string) => Math.max(0, Number(v) || 0);

  async function save() {
    setError('');
    if (!siteId) { setError(t('field.form.noSites')); return; }
    const held = rows.filter((r) => r.held);
    // 처리 건수가 의결 건수를 넘을 수는 없다 — 이행률 100% 초과가 나온다
    const bad = held.find((r) => r.processed > r.resolutions);
    if (bad) {
      setError(t('dashboard.committee.processedTooMany', { quarter: t(`quarter.${bad.quarter}`) }));
      return;
    }
    if (held.some((r) => r.attendanceRate > 100)) {
      setError(t('dashboard.committee.rateTooHigh'));
      return;
    }
    setSaving(true);
    try {
      // 개최 분기 → upsert, 미개최로 끈 기존 기록 → 삭제
      const writes = held.map((r) =>
        api.post('/committees', {
          siteId, year, quarter: r.quarter,
          attendanceRate: Math.round(r.attendanceRate * 100) / 100,
          resolutions: r.resolutions,
          processed: r.processed,
        }),
      );
      const deletes = rows
        .filter((r) => !r.held && r.id)
        .map((r) => api.del(`/committees/${r.id}`));
      await Promise.all([...writes, ...deletes]);
      flash(t('common.saved'));
      nav('/dashboard/above');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(code === 'NETWORK_ERROR' ? t('common.errorNetwork') : t('common.errorSave'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        <div className="panel h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <FormHeader
        title={`${t('dashboard.committee.title')} · ${t('common.edit')}`}
        description={`${year} · ${siteLabel}`}
      />
      <Banner tone="error">{error}</Banner>

      <FormSection title={t('dashboard.committee.sub')}>
        <div className="-mx-4 overflow-x-auto">
          <table className="grid-table">
            <thead>
              <tr>
                <th>{t('context.quarter')}</th>
                <th className="w-28 text-center">{t('dashboard.committee.held')}</th>
                <th className="w-32 text-right">{t('dashboard.committee.attendanceRate')}</th>
                <th className="w-28 text-right">{t('dashboard.committee.resolutions')}</th>
                <th className="w-28 text-right">{t('dashboard.committee.processed')}</th>
                <th className="w-24 text-right">{t('dashboard.committee.implementationRate')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.quarter}>
                  <td className="font-medium">{t(`quarter.${r.quarter}`)}</td>
                  {/* 개최/미개최 토글 — 미개최면 아래 입력이 비활성화된다 */}
                  <td className="text-center">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={r.held}
                      onClick={() => setRows((p) => p.map((x, j) => (j === i ? { ...x, held: !x.held } : x)))}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span className={cn('relative h-4 w-7 rounded-full transition-colors', r.held ? 'bg-primary' : 'bg-input')}>
                        <span className={cn('absolute top-0.5 size-3 rounded-full bg-white transition-transform', r.held ? 'translate-x-3.5' : 'translate-x-0.5')} />
                      </span>
                      <span className={cn('text-2xs font-semibold', r.held ? 'text-primary' : 'text-muted-foreground')}>
                        {t(r.held ? 'dashboard.committee.heldYes' : 'dashboard.committee.heldNo')}
                      </span>
                    </button>
                  </td>
                  {(['attendanceRate', 'resolutions', 'processed'] as const).map((k) => (
                    <td key={k}>
                      <input
                        type="number"
                        min={0}
                        max={k === 'attendanceRate' ? 100 : undefined}
                        step={k === 'attendanceRate' ? '0.1' : '1'}
                        value={r.held ? r[k] : 0}
                        disabled={!r.held}
                        aria-label={`${t(`quarter.${r.quarter}`)} ${t(`dashboard.committee.${k}`)}`}
                        onChange={(e) => setRows((p) => p.map((x, j) => (j === i ? { ...x, [k]: num(e.target.value) } : x)))}
                        className="field h-8 text-right disabled:opacity-40"
                      />
                    </td>
                  ))}
                  {/* 이행률은 계산값이라 읽기 전용 */}
                  <td className="text-right font-bold tabular-nums">
                    {r.held && r.resolutions ? Math.round((r.processed / r.resolutions) * 100) : 0}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FormSection>

      <FormActions onCancel={() => nav('/dashboard/above')} onSave={() => void save()} saving={saving} />
    </div>
  );
}
