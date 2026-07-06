import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import ListPage, { type Cell } from '../ListPage';
import DetailPage from '../DetailPage';
import FilterSelect, { StatusBadge, useCodeLabel } from '@/components/FilterSelect';
import {
  Banner, FormActions, FormHeader, FormSection, Row, SelectField, TextField,
} from '@/components/form';
import type { Code } from '@/domain/codes';
import { useScope, siteIdOfScope } from '@/console/scope';
import { flash } from '@/store/store';
import { useList, useOne } from '@/store/useList';
import { api, ApiError } from '@/api';

/**
 * ── 건설기계 (실 API) ──────────────────────────────────────────────────────
 * ⚠️ **원본 화면을 확보하지 못했다.** `/admin/machine/insert|update`가 하수급사 권한
 * 전용이라 관리자 세션으로는 302로 막힌다. 그래서 필드는 **대시보드에서 역설계한 추정**이고,
 * 백엔드도 그 스펙을 따른다(원본 확인되면 양쪽을 함께 고친다).
 *
 * 검사만료일을 넣은 이유: 건설기계는 정기검사가 법정 요건이고, 만료된 장비의 현장 투입은
 * 기술인 서류상태와 같은 성격의 통제 지점이다. 만료 임박은 **색+텍스트**로 알린다.
 * ─────────────────────────────────────────────────────────────────────────
 */
interface Machine {
  id: string;
  siteId: string;
  contractorId: string | null;
  type: string;
  model: string | null;
  plateNo: string | null;
  driver: string | null;
  inspectionDue: string | null;
  startDate: string | null;
  status: string;
}

/** 장비 종류 — 대시보드 레이더의 축이 그대로 코드가 된다 */
export const MACHINE_TYPES: Code[] = [
  { value: 'aerial', key: 'machine.type.aerial' },
  { value: 'forklift', key: 'machine.type.forklift' },
  { value: 'crane', key: 'machine.type.crane' },
  { value: 'excavator', key: 'machine.type.excavator' },
  { value: 'etc', key: 'machine.type.etc' },
];

export const MACHINE_STATUSES: Code[] = [
  { value: 'operating', key: 'machine.status.operating' },
  { value: 'standby', key: 'machine.status.standby' },
  { value: 'repair', key: 'machine.status.repair' },
  { value: 'released', key: 'machine.status.released' },
];

const STATUS_STYLE: Record<string, string> = {
  operating: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  standby: 'bg-secondary text-muted-foreground',
  repair: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  released: 'bg-secondary text-muted-foreground',
};

/** 검사만료가 30일 내면 경고로 표시한다 — 만료 장비는 현장 투입이 막혀야 한다. */
function inspectionSoon(due: string | null): boolean {
  if (!due) return false;
  const days = (new Date(due).getTime() - Date.now()) / 86_400_000;
  return days < 30;
}

// ── 목록 ────────────────────────────────────────────────────────────────────
export function MachineList() {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const { scope } = useScope();
  const siteId = siteIdOfScope(scope);
  const [f, setF] = useState({ type: '', status: '' });

  const { rows, loading, errorCode, reload } = useList<Machine>('/machines', {
    siteId,
    type: f.type || undefined,
    status: f.status || undefined,
  });
  // 소속 하수급사 이름 조인 — 행은 contractorId만 갖는다
  const { rows: contractors } = useList<{ id: string; name: string }>('/contractors', { type: 'under' });

  return (
    <ListPage
      title={t('machine.title')}
      excel
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      createLabel={t('common.register')}
      createTo="/machine/insert"
      rowLink={(i) => `/machine/view/${rows[i]?.id ?? ''}`}
      filters={
        <>
          <FilterSelect label="machine.columns.type" value={f.type} options={MACHINE_TYPES} onChange={(v) => setF({ ...f, type: v })} />
          <FilterSelect label="filter.status" value={f.status} options={MACHINE_STATUSES} onChange={(v) => setF({ ...f, status: v })} />
        </>
      }
      columns={[
        { key: 'machine.columns.type' },
        { key: 'machine.columns.model' },
        { key: 'machine.columns.plateNo' },
        { key: 'filter.subcontractor' },
        { key: 'machine.columns.driver' },
        { key: 'machine.columns.inspectionDue', align: 'center' },
        { key: 'filter.status', align: 'center' },
      ]}
      rows={rows.map((r): Cell[] => [
        label(MACHINE_TYPES, r.type),
        r.model ?? '—',
        r.plateNo ?? '—',
        (r.contractorId && contractors.find((c) => c.id === r.contractorId)?.name) || '—',
        r.driver ?? '—',
        // 검사만료 임박은 색+텍스트로 표시 (색만으로 전달하지 않는다)
        <span
          key={r.id}
          className={inspectionSoon(r.inspectionDue) ? 'font-semibold text-red-700 dark:text-red-400' : ''}
        >
          {r.inspectionDue ?? '—'}
          {inspectionSoon(r.inspectionDue) && ` · ${t('machine.inspectionSoon')}`}
        </span>,
        <StatusBadge key={`s${r.id}`} codes={MACHINE_STATUSES} value={r.status} styleMap={STATUS_STYLE} />,
      ])}
    />
  );
}

// ── 상세 ────────────────────────────────────────────────────────────────────
export function MachineDetail() {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const { id = '' } = useParams();
  const { data: m, loading, errorCode, reload } = useOne<Machine>(id ? `/machines/${id}` : null);
  const { rows: contractors } = useList<{ id: string; name: string }>('/contractors', { type: 'under' });
  const { rows: sites } = useList<{ id: string; name: string }>('/sites', { active: 'true' });

  async function del() {
    try {
      await api.del(`/machines/${id}`);
      flash(t('common.deleted'));
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      alert(code === 'NETWORK_ERROR' ? t('common.errorNetwork') : t('common.errorDelete'));
      throw err; // DetailPage가 이동하지 않게
    }
  }

  return (
    <DetailPage
      title={m ? `${label(MACHINE_TYPES, m.type)} · ${m.model ?? ''}` : ''}
      subtitle={m?.plateNo ?? undefined}
      loading={loading}
      errorCode={errorCode}
      onRetry={reload}
      editTo={m ? `/machine/update/${m.id}` : undefined}
      onDelete={m ? del : undefined}
      listTo="/machine"
      rows={
        m
          ? [
              { label: t('filter.site'), value: sites.find((s) => s.id === m.siteId)?.name ?? '—' },
              { label: t('filter.subcontractor'), value: (m.contractorId && contractors.find((c) => c.id === m.contractorId)?.name) || '—' },
              { label: t('machine.columns.type'), value: label(MACHINE_TYPES, m.type) },
              { label: t('machine.columns.model'), value: m.model ?? '—' },
              { label: t('machine.columns.plateNo'), value: m.plateNo ?? '—' },
              { label: t('machine.columns.driver'), value: m.driver ?? '—' },
              { label: t('machine.columns.startDate'), value: m.startDate ?? '—' },
              { label: t('machine.columns.inspectionDue'), value: m.inspectionDue ?? '—' },
              { label: t('filter.status'), value: label(MACHINE_STATUSES, m.status) },
            ]
          : []
      }
    />
  );
}

// ── 등록·수정 ───────────────────────────────────────────────────────────────
export function MachineForm() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();
  const editing = Boolean(id);

  const { rows: contractors } = useList<{ id: string; name: string }>('/contractors', { type: 'under' });
  const { rows: sites } = useList<{ id: string; name: string }>('/sites', { active: 'true' });
  const { data: existing, loading: loadingExisting } = useOne<Machine>(editing && id ? `/machines/${id}` : null);

  const [form, setForm] = useState({
    siteId: '', contractorId: '', type: '', model: '', plateNo: '',
    driver: '', startDate: '', inspectionDue: '', status: 'operating',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!existing) return;
    setForm({
      siteId: existing.siteId,
      contractorId: existing.contractorId ?? '',
      type: existing.type,
      model: existing.model ?? '',
      plateNo: existing.plateNo ?? '',
      driver: existing.driver ?? '',
      startDate: existing.startDate ?? '',
      inspectionDue: existing.inspectionDue ?? '',
      status: existing.status,
    });
  }, [existing]);

  async function save() {
    setError('');
    if (!form.siteId || !form.type || !form.model) {
      setError(t('machine.form.required'));
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        type: form.type,
        model: form.model,
        ...(form.contractorId ? { contractorId: form.contractorId } : {}),
        ...(form.plateNo ? { plateNo: form.plateNo } : {}),
        ...(form.driver ? { driver: form.driver } : {}),
        ...(form.startDate ? { startDate: form.startDate } : {}),
        ...(form.inspectionDue ? { inspectionDue: form.inspectionDue } : {}),
        status: form.status,
      };
      if (editing && id) await api.patch(`/machines/${id}`, payload);
      else await api.post('/machines', { siteId: form.siteId, ...payload });
      flash(t('common.saved'));
      nav('/machine');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(
        code === 'VALIDATION_FAILED'
          ? t('field.form.validationFailed')
          : code === 'NETWORK_ERROR'
            ? t('common.errorNetwork')
            : t('common.errorSave'),
      );
    } finally {
      setSaving(false);
    }
  }

  if (editing && loadingExisting) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        <div className="panel h-52 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3">
      <FormHeader
        title={`${t('machine.title')} · ${editing ? t('common.edit') : t('common.register')}`}
        description={t('machine.form.estimateNote')}
      />
      <Banner tone="error">{error}</Banner>

      <FormSection title={t('form.basic')}>
        <Row cols={2}>
          {/* 현장은 등록 후 옮기지 않는다 — 수정 땐 잠근다(백엔드도 siteId를 안 받는다) */}
          <SelectField label={t('filter.site')} required value={form.siteId} onChange={(v) => set('siteId', v)} disabled={editing} options={sites.map((s) => ({ value: s.id, label: s.name }))} />
          <SelectField label={t('filter.subcontractor')} value={form.contractorId} onChange={(v) => set('contractorId', v)} options={contractors.map((c) => ({ value: c.id, label: c.name }))} />
        </Row>
        <Row>
          <SelectField label={t('machine.columns.type')} required value={form.type} onChange={(v) => set('type', v)} options={MACHINE_TYPES} />
          <TextField label={t('machine.columns.model')} required value={form.model} onChange={(v) => set('model', v)} />
          <TextField label={t('machine.columns.plateNo')} value={form.plateNo} onChange={(v) => set('plateNo', v)} />
        </Row>
        <Row>
          <TextField label={t('machine.columns.driver')} value={form.driver} onChange={(v) => set('driver', v)} />
          <TextField label={t('machine.columns.startDate')} type="date" value={form.startDate} onChange={(v) => set('startDate', v)} />
          <SelectField label={t('filter.status')} value={form.status} onChange={(v) => set('status', v)} options={MACHINE_STATUSES} />
        </Row>
      </FormSection>

      <FormSection title={t('machine.form.inspectionTitle')} description={t('machine.form.inspectionDesc')}>
        <Row cols={2}>
          <TextField label={t('machine.columns.inspectionDue')} type="date" value={form.inspectionDue} onChange={(v) => set('inspectionDue', v)} />
        </Row>
      </FormSection>

      <FormActions onCancel={() => nav('/machine')} onSave={() => void save()} saving={saving} />
    </div>
  );
}
