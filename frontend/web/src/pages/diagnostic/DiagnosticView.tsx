import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Lock, Trash2, XCircle } from 'lucide-react';

import { Banner, FormHeader, FormSection, inputCls } from '@/components/form';
import { EmptyState } from '@/components/ui/primitives';
import { StatusBadge } from '@/components/FilterSelect';
import { APPROVAL_STATUSES, APPROVAL_STYLE, EVL_STATUSES, isPlus } from '@/domain/codes';
import { flash } from '@/store/store';
import { useArray, useList, useOne } from '@/store/useList';
import { api, ApiError } from '@/api';
import { cn } from '@/lib/utils';

/**
 * ── 진단 상세 (실 API) ─────────────────────────────────────────────────────
 * 가디언 `/admin/diagnostic/view/{id}` + 승인 워크플로.
 *
 * 상태에 따라 가능한 조치가 갈린다 (백엔드 canTransition과 같은 규칙):
 *   대기 → 승인 · 반려 · 삭제
 *   승인 → 확정 · 반려
 *   반려 → 삭제 (수정 후 재상신은 수정 경로)
 *   확정 → (없음 — 이미 집계에 들어간 값)
 *
 * ⚠️ **반려는 사유 필수**다. 사유가 대상자에게 전달되므로 빈 반려를 막는다.
 * ⚠️ **승인·확정된 건은 삭제·수정 불가** — 이미 순위에 반영된 값이라 조용히 사라지면
 *    지난 분기 점수가 소급 변동한다(백엔드가 DIAGNOSTIC_ALREADY_DECIDED로 막는다).
 * ─────────────────────────────────────────────────────────────────────────
 */
interface HistoryRow {
  id: string;
  status: string;
  previousStatus: string | null;
  reason: string | null;
  createdAt: string;
}
interface DiagnosticDetail {
  id: string;
  evlStatus: string;
  approval: string;
  siteId: string;
  lineId: string | null;
  aboveContractorId: string | null;
  contractorId: string | null;
  engineerId: string | null;
  className: string | null;
  itemName: string | null;
  point: number;
  caseCount: number;
  totalScore: number;
  detectedAt: string;
  place: string | null;
  note: string | null;
  createdAt: string;
  history: HistoryRow[];
}

export default function DiagnosticView() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();

  const { data: d, loading, errorCode, reload } = useOne<DiagnosticDetail>(id ? `/diagnostics/${id}` : null);

  // 이름 조인 — 진단 행은 id만 갖는다(분류·항목명만 스냅샷)
  const { rows: contractors } = useList<{ id: string; name: string }>('/contractors');
  const { rows: sites } = useList<{ id: string; name: string }>('/sites', { active: 'true' });
  const { rows: engineers } = useList<{ id: string; name: string; birthDate: string | null }>('/engineers', {});
  const { rows: lines } = useArray<{ id: string; name: string }>(d?.siteId ? `/sites/${d.siteId}/lines` : null);

  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        <div className="panel h-72 animate-pulse" />
      </div>
    );
  }
  if (errorCode || !d) {
    const notFound = errorCode === 'DIAGNOSTIC_NOT_FOUND' || errorCode === 'NOT_FOUND';
    return (
      <div className="mx-auto flex max-w-3xl flex-col">
        <EmptyState
          title={notFound ? t('common.notFoundTitle') : t('common.errorLoad')}
          hint={notFound ? t('common.notFoundHint') : t('common.errorRetryHint')}
        />
      </div>
    );
  }

  const nameOf = (list: { id: string; name: string }[], ref: string | null) =>
    (ref && list.find((x) => x.id === ref)?.name) || '—';
  const engineer = d.engineerId ? engineers.find((e) => e.id === d.engineerId) : null;

  const plus = isPlus(d.evlStatus);
  const canDelete = d.approval === 'pending' || d.approval === 'rejected';
  const canApprove = d.approval === 'pending';
  const canConfirm = d.approval === 'approved';
  const canReject = d.approval === 'pending' || d.approval === 'approved';

  async function decide(status: 'approved' | 'rejected' | 'confirmed', why?: string) {
    setError('');
    setBusy(true);
    try {
      await api.post(`/diagnostics/${id}/decision`, { status, ...(why ? { reason: why } : {}) });
      flash(t('common.saved'));
      setRejecting(false);
      setReason('');
      reload(); // 상태·이력을 새로 받아 화면에서 바로 반영
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(
        code === 'DIAGNOSTIC_ALREADY_DECIDED'
          ? t('diagnostic.view.alreadyDecided')
          : code === 'DIAGNOSTIC_INVALID_TRANSITION'
            ? t('diagnostic.view.invalidTransition')
            : code === 'DIAGNOSTIC_REJECT_REASON_REQUIRED'
              ? t('diagnostic.view.reasonRequired')
              : code === 'NETWORK_ERROR'
                ? t('common.errorNetwork')
                : t('common.errorSave'),
      );
    } finally {
      setBusy(false);
    }
  }

  function submitReject() {
    if (!reason.trim()) {
      setError(t('diagnostic.view.reasonRequired'));
      return;
    }
    void decide('rejected', reason.trim());
  }

  async function remove() {
    if (!confirm(t('form.confirmDelete'))) return;
    setError('');
    setBusy(true);
    try {
      await api.del(`/diagnostics/${id}`);
      flash(t('common.saved'));
      nav(`/diagnostic?point=${plus ? 'increase' : 'deducted'}`);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(code === 'DIAGNOSTIC_ALREADY_DECIDED' ? t('diagnostic.view.alreadyDecided') : t('common.errorSave'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <FormHeader title={`${t('diagnostic.title')} · ${t('common.detail')}`} />
      <Banner tone="error">{error}</Banner>

      <FormSection title={t('diagnostic.view.summary')}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold text-white', plus ? 'bg-emerald-600' : 'bg-red-600')}>
            {t(EVL_STATUSES.find((e) => e.value === d.evlStatus)?.key ?? '')}
          </span>
          <StatusBadge codes={APPROVAL_STATUSES} value={d.approval} styleMap={APPROVAL_STYLE} />
          <span className={cn('ml-auto text-2xl font-black tabular-nums', plus ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400')}>
            {plus ? '+' : '−'}
            {d.totalScore}
            <span className="text-muted-foreground ml-1 text-xs font-normal">{t('common.unitOf.point')}</span>
          </span>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          <Item label={t('diagnostic.form.site')} value={`${nameOf(sites, d.siteId)}${d.lineId ? ` · ${nameOf(lines, d.lineId)}` : ''}`} />
          <Item label={t('diagnostic.form.above')} value={nameOf(contractors, d.aboveContractorId)} />
          <Item label={t('filter.subcontractor')} value={nameOf(contractors, d.contractorId)} />
          <Item
            label={t('diagnostic.columns.engineer')}
            value={engineer ? `${engineer.name}${engineer.birthDate ? ` (${engineer.birthDate})` : ''}` : '—'}
          />
          <Item label={t('diagnostic.form.category')} value={d.className ?? '—'} />
          <Item label={t('diagnostic.form.item')} value={d.itemName ?? '—'} />
          <Item label={t('diagnostic.view.pointPerCase')} value={`${d.point} × ${d.caseCount}${t('common.unitOf.case')}`} />
          <Item label={t('diagnostic.form.detectedAt')} value={d.detectedAt?.replace('T', ' ').slice(0, 16) ?? '—'} />
          <Item label={t('diagnostic.form.place')} value={d.place ?? '—'} />
        </dl>
        {d.note && (
          <div className="bg-secondary/40 mt-3 rounded-lg p-3">
            <p className="text-muted-foreground mb-1 text-[11px]">{t('diagnostic.form.note')}</p>
            <p className="whitespace-pre-wrap text-sm">{d.note}</p>
          </div>
        )}
      </FormSection>

      {/* 승인·반려 이력 */}
      {d.history.length > 0 && (
        <FormSection title={t('diagnostic.view.historyTitle')}>
          <ol className="flex flex-col gap-2">
            {d.history.map((h) => (
              <li key={h.id} className="flex items-start gap-3 border-b pb-2 text-sm last:border-0 last:pb-0">
                <StatusBadge codes={APPROVAL_STATUSES} value={h.status} styleMap={APPROVAL_STYLE} />
                <div className="min-w-0 flex-1">
                  {h.reason && <p className="whitespace-pre-wrap">{h.reason}</p>}
                  <p className="text-muted-foreground text-[11px]">{h.createdAt?.replace('T', ' ').slice(0, 16)}</p>
                </div>
              </li>
            ))}
          </ol>
        </FormSection>
      )}

      {/* 반려 — 사유 필수 */}
      {rejecting && (
        <FormSection title={t('diagnostic.view.rejectTitle')} description={t('diagnostic.view.rejectDesc')}>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={cn(inputCls, 'h-auto resize-none py-2')}
          />
        </FormSection>
      )}

      <div className="flex flex-wrap justify-end gap-2 pb-6">
        <button type="button" onClick={() => nav(-1)} className="hover:bg-secondary h-10 rounded-lg border px-4 text-sm font-medium transition">
          {t('common.close')}
        </button>

        {canDelete && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-red-600/40 px-4 text-sm font-medium text-red-600 transition hover:bg-red-600/10 disabled:opacity-45 dark:text-red-400"
          >
            <Trash2 className="size-4" aria-hidden />
            {t('common.delete')}
          </button>
        )}

        {/* 반려: 사유 입력 → 확정 */}
        {rejecting ? (
          <button
            type="button"
            disabled={busy}
            onClick={submitReject}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-red-600 px-5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-45"
          >
            {t('diagnostic.view.rejectConfirm')}
          </button>
        ) : (
          canReject && (
            <button
              type="button"
              disabled={busy}
              onClick={() => { setRejecting(true); setError(''); }}
              className="hover:bg-secondary inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-sm font-medium transition disabled:opacity-45"
            >
              <XCircle className="size-4" aria-hidden />
              {t('code.approval.rejected')}
            </button>
          )
        )}

        {canApprove && !rejecting && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void decide('approved')}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-45"
          >
            <CheckCircle2 className="size-4" aria-hidden />
            {t('diagnostic.view.approve')}
          </button>
        )}

        {canConfirm && !rejecting && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void decide('confirmed')}
            className="bg-primary text-primary-foreground inline-flex h-10 items-center gap-1.5 rounded-lg px-5 text-sm font-semibold transition hover:opacity-90 disabled:opacity-45"
          >
            <Lock className="size-4" aria-hidden />
            {t('diagnostic.view.confirm')}
          </button>
        )}
      </div>
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 gap-3 border-b py-1.5 last:border-0">
      <dt className="text-muted-foreground w-32 shrink-0 text-xs">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm">{value}</dd>
    </div>
  );
}
