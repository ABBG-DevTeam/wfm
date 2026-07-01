import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import {
  AddressField, Banner, FileField, FormActions, FormHeader, FormSection,
  Row, SelectField, TextField,
} from '@/components/form';
import { StatusBadge } from '@/components/FilterSelect';
import {
  DOC_STATUSES, DOC_STATUS_STYLE, DUTIES, NATIONALITIES, POSITIONS,
  VISA_STATUSES, WORK_STATUSES,
} from '@/domain/codes';
import { flash } from '@/store/store';
import { useList, useOne } from '@/store/useList';
import { api, ApiError } from '@/api';

/**
 * ── 기술인 수정 (실 API) ──────────────────────────────────────────────────
 * 가디언 `/admin/engineer/update/{id}`.
 *
 * ⚠️ **등록(insert) 화면이 없다.** 원본도 `/engineer/insert`가 목록으로 튕긴다.
 * 기술인은 다른 경로(하수급사 계정 등)로 들어오고, 관리자는 **수정만** 한다.
 *
 * 서류상태는 여기서 못 고친다 — **현장 필수서류 × 제출 이력으로 자동 판정**된다.
 * 그래서 읽기 전용으로 보여만 준다.
 * ─────────────────────────────────────────────────────────────────────────
 */
interface EngineerDetail {
  loginId: string | null;
  name: string;
  nameEn: string | null;
  nationality: string;
  visa: string | null;
  gender: string | null;
  birthDate: string | null;
  phone: string | null;
  bloodRh: string | null;
  bloodType: string | null;
  contractorId: string | null;
  position: string;
  duty: string;
  siteId: string | null;
  startDate: string | null;
  endDate: string | null;
  workStatus: string;
  interviewStatus: string | null;
  healthStatus: string | null;
  zipcode: string | null;
  addr1: string | null;
  addr2: string | null;
  docStatus: string;
}

const empty = {
  name: '', nameEn: '', nationality: 'domestic', visa: '', gender: 'M',
  birthDate: '', phone: '', bloodRh: 'RH+', bloodType: 'a',
  contractorId: '', position: 'skilled', duty: 'signaler',
  siteId: '', startDate: '', endDate: '',
  workStatus: 'active', interviewStatus: '', healthStatus: '',
  zipcode: '', addr1: '', addr2: '',
};

export default function EngineerForm() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();

  // 옵션 실데이터 — 소속(하수급사)·현장
  const { rows: subs } = useList<{ id: string; name: string }>('/contractors', { type: 'under' });
  const { rows: sites } = useList<{ id: string; name: string }>('/sites', { active: 'true' });
  const subOptions = subs.map((s) => ({ value: s.id, label: s.name }));
  const siteOptions = sites.map((s) => ({ value: s.id, label: s.name }));

  const { data: existing, loading: loadingExisting } = useOne<EngineerDetail>(id ? `/engineers/${id}` : null);

  const [form, setForm] = useState(empty);
  const [docStatus, setDocStatus] = useState('renewal');
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!existing) return;
    setForm({
      name: existing.name,
      nameEn: existing.nameEn ?? '',
      nationality: existing.nationality,
      visa: existing.visa ?? '',
      gender: existing.gender ?? 'M',
      birthDate: existing.birthDate ?? '',
      phone: existing.phone ?? '',
      bloodRh: existing.bloodRh ?? 'RH+',
      bloodType: existing.bloodType ?? 'a',
      contractorId: existing.contractorId ?? '',
      position: existing.position,
      duty: existing.duty,
      siteId: existing.siteId ?? '',
      startDate: existing.startDate ?? '',
      endDate: existing.endDate ?? '',
      workStatus: existing.workStatus,
      interviewStatus: existing.interviewStatus ?? '',
      healthStatus: existing.healthStatus ?? '',
      zipcode: existing.zipcode ?? '',
      addr1: existing.addr1 ?? '',
      addr2: existing.addr2 ?? '',
    });
    setDocStatus(existing.docStatus);
  }, [existing]);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const foreign = form.nationality === 'foreign';

  async function save() {
    setError('');
    if (!form.name || !form.duty) {
      setError(t('engineer.form.required'));
      return;
    }
    if (foreign && !form.visa) {
      setError(t('engineer.form.visaRequired'));
      return;
    }
    if (!id) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        ...(form.nameEn ? { nameEn: form.nameEn } : {}),
        nationality: form.nationality,
        // 내국인으로 바꾸면 백엔드가 visa를 null로 정리한다 — 외국인일 때만 보낸다
        ...(foreign && form.visa ? { visa: form.visa } : {}),
        ...(form.gender ? { gender: form.gender } : {}),
        ...(form.birthDate ? { birthDate: form.birthDate } : {}),
        ...(form.phone ? { phone: form.phone } : {}),
        ...(form.bloodRh ? { bloodRh: form.bloodRh } : {}),
        ...(form.bloodType ? { bloodType: form.bloodType } : {}),
        ...(form.contractorId ? { contractorId: form.contractorId } : {}),
        position: form.position,
        duty: form.duty,
        ...(form.siteId ? { siteId: form.siteId } : {}),
        ...(form.startDate ? { startDate: form.startDate } : {}),
        ...(form.endDate ? { endDate: form.endDate } : {}),
        workStatus: form.workStatus,
        ...(form.interviewStatus ? { interviewStatus: form.interviewStatus } : {}),
        ...(form.healthStatus ? { healthStatus: form.healthStatus } : {}),
        ...(form.zipcode ? { zipcode: form.zipcode } : {}),
        ...(form.addr1 ? { addr1: form.addr1 } : {}),
        ...(form.addr2 ? { addr2: form.addr2 } : {}),
      };
      await api.patch(`/engineers/${id}`, payload);
      flash(t('common.saved'));
      nav('/engineer');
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

  if (loadingExisting) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        {[0, 1, 2].map((i) => <div key={i} className="panel h-40 animate-pulse" />)}
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-3">
      <FormHeader title={`${t('engineer.title')} · ${t('common.edit')}`} description={t('engineer.form.guide')} />
      <Banner tone="error">{error}</Banner>

      <FormSection title={t('form.basic')}>
        <Row cols={2}>
          <TextField label={t('engineer.columns.name')} required value={form.name} onChange={(v) => set('name', v)} />
          <TextField label={t('engineer.form.nameEn')} value={form.nameEn} onChange={(v) => set('nameEn', v)} />
        </Row>
        <Row>
          <SelectField label={t('filter.nationality')} required value={form.nationality} onChange={(v) => set('nationality', v)} options={NATIONALITIES} />
          {/* 외국인일 때만 체류자격 — 내국인에게 물으면 폼이 지저분해진다 */}
          {foreign && (
            <SelectField label={t('engineer.form.visa')} required value={form.visa} onChange={(v) => set('visa', v)} options={VISA_STATUSES} />
          )}
          <SelectField
            label={t('engineer.form.gender')}
            value={form.gender}
            onChange={(v) => set('gender', v)}
            options={[{ value: 'M', label: t('engineer.form.male') }, { value: 'W', label: t('engineer.form.female') }]}
          />
        </Row>
        <Row>
          <TextField label={t('engineer.columns.birthDate')} type="date" value={form.birthDate} onChange={(v) => set('birthDate', v)} />
          <TextField label={t('engineer.columns.phone')} value={form.phone} onChange={(v) => set('phone', v)} maxLength={13} />
          <Row cols={2}>
            <SelectField label="Rh" value={form.bloodRh} onChange={(v) => set('bloodRh', v)} options={[{ value: 'RH+', label: 'RH+' }, { value: 'RH-', label: 'RH−' }]} />
            <SelectField label={t('engineer.form.bloodType')} value={form.bloodType} onChange={(v) => set('bloodType', v)} options={['a', 'b', 'o', 'ab'].map((b) => ({ value: b, label: t(`code.bloodType.${b}`) }))} />
          </Row>
        </Row>
        <AddressField label={t('contractor.form.address')} zipcode={form.zipcode} addr1={form.addr1} addr2={form.addr2} onChange={(v) => setForm((f) => ({ ...f, ...v }))} />
        <FileField label={t('engineer.form.photo')} value={photo} onChange={setPhoto} accept="image/*" hint={t('engineer.form.photoHint')} />
      </FormSection>

      {/* ── 소속·직무 ── */}
      <FormSection title={t('engineer.form.affiliationTitle')}>
        <Row>
          <SelectField label={t('filter.subcontractor')} value={form.contractorId} onChange={(v) => set('contractorId', v)} options={subOptions} hint={subOptions.length === 0 ? t('field.form.noAbove') : undefined} />
          <SelectField label={t('filter.position')} value={form.position} onChange={(v) => set('position', v)} options={POSITIONS} />
          {/* 직무는 안전 역할이라 필수 — 필요 제출서류가 여기서 갈린다 */}
          <SelectField label={t('filter.duty')} required value={form.duty} onChange={(v) => set('duty', v)} options={DUTIES} hint={t('engineer.form.dutyHint')} />
        </Row>
      </FormSection>

      {/* ── 현장 배정 ── */}
      <FormSection title={t('engineer.form.assignTitle')} description={t('engineer.form.assignDesc')}>
        <Row>
          <SelectField label={t('filter.site')} value={form.siteId} onChange={(v) => set('siteId', v)} options={siteOptions} hint={siteOptions.length === 0 ? t('field.form.noSites') : undefined} />
          <SelectField label={t('engineer.form.workStatus')} value={form.workStatus} onChange={(v) => set('workStatus', v)} options={WORK_STATUSES} />
        </Row>
        <Row cols={2}>
          <TextField label={t('engineer.form.startDate')} type="date" value={form.startDate} onChange={(v) => set('startDate', v)} />
          <TextField label={t('engineer.form.endDate')} type="date" value={form.endDate} onChange={(v) => set('endDate', v)} />
        </Row>
      </FormSection>

      {/* ── 면담·보건·서류 ── */}
      <FormSection title={t('engineer.form.statusTitle')}>
        <Row>
          <TextField label={t('engineer.form.interviewStatus')} value={form.interviewStatus} onChange={(v) => set('interviewStatus', v)} />
          <TextField label={t('engineer.form.healthStatus')} value={form.healthStatus} onChange={(v) => set('healthStatus', v)} />
          {/* 서류상태는 계산 결과라 편집 불가 */}
          {/* 서류상태는 계산 결과라 편집 불가 — 라벨·힌트를 다른 필드와 같은 규격으로 */}
          <div className="flex min-w-0 flex-col">
            <span className="text-muted-foreground mb-1 text-2xs font-medium">{t('filter.docStatus')}</span>
            <div className="flex h-[var(--control-h)] items-center">
              <StatusBadge codes={DOC_STATUSES} value={docStatus} styleMap={DOC_STATUS_STYLE} />
            </div>
            <span className="text-muted-foreground mt-1 text-2xs leading-snug">{t('engineer.form.docStatusReadonly')}</span>
          </div>
        </Row>
      </FormSection>

      <FormActions onCancel={() => nav('/engineer')} onSave={() => void save()} saving={saving} />
      <span className="sr-only">{id}</span>
    </div>
  );
}
