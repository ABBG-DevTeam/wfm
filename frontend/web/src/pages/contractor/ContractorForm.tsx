import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import {
  AddressField, Banner, EmailField, FileField, FormActions, FormHeader, FormSection,
  Row, SelectField, TextAreaField, TextField,
} from '@/components/form';
import { flash } from '@/store/store';
import { useList, useOne } from '@/store/useList';
import { api, ApiError } from '@/api';
import { cn } from '@/lib/utils';

/**
 * ── 원도급사 · 하수급사 등록/수정 (실 API) ────────────────────────────────
 * 두 화면의 필드가 거의 같아 한 컴포넌트로 만들고 `type`으로 갈랐다.
 *
 * ⚠️ **비밀번호 입력란이 없다.** 원본과 동일 — 아이디만 부여하고 초기 비밀번호는
 * 서버가 만들어 전달한다.
 *
 * ⚠️ **원본은 "원도급사가 하수급사를 연결"하지만 우리 백엔드엔 그 관계가 없다.**
 * 백엔드는 각 업체가 **어느 현장에 참여하는가**(`sites[]`)로 모델링한다 —
 * 원-하 관계는 같은 현장에 있으면 그 현장의 원도급사로 자연히 이어진다.
 * 그래서 이 폼은 현장 참여를 고른다(그게 목록의 현장 필터를 실제로 동작시킨다).
 * ─────────────────────────────────────────────────────────────────────────
 */
interface ContractorDetail {
  loginId: string | null;
  businessNo: string;
  name: string;
  representative: string | null;
  phone: string | null;
  email: string | null;
  zipcode: string | null;
  addr1: string | null;
  addr2: string | null;
  slogan: string | null;
  process: string | null;
  noAccidentTarget: number | null;
  accidentTarget: number | null;
  lawsTarget: number | null;
  etcTarget: number | null;
  sites: { siteId: string; endDate: string | null }[];
}

export default function ContractorForm({ type }: { type: 'above' | 'under' }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();
  const editing = Boolean(id);
  const listPath = type === 'above' ? '/above' : '/under';

  // 현장 참여 선택지 — 실제 현장 목록
  const { rows: allSites } = useList<{ id: string; name: string }>('/sites', { active: 'true' });
  // 수정 시 기존값
  const { data: existing, loading: loadingExisting } = useOne<ContractorDetail>(
    editing && id ? `/contractors/${id}` : null,
  );

  const [form, setForm] = useState({
    loginId: '', businessNo: '', name: '', representative: '', phone: '',
    emailLocal: '', emailDomain: 'direct',
    zipcode: '', addr1: '', addr2: '',
    slogan: '', process: '',
    noAccidentTarget: '', accidentTarget: '', lawsTarget: '', etcTarget: '',
  });
  const [siteIds, setSiteIds] = useState<string[]>([]);
  const [license, setLicense] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!existing) return;
    const [local, domain] = (existing.email ?? '').split('@');
    setForm({
      loginId: existing.loginId ?? '',
      businessNo: existing.businessNo,
      name: existing.name,
      representative: existing.representative ?? '',
      phone: existing.phone ?? '',
      emailLocal: local ?? '',
      emailDomain: domain || 'direct',
      zipcode: existing.zipcode ?? '',
      addr1: existing.addr1 ?? '',
      addr2: existing.addr2 ?? '',
      slogan: existing.slogan ?? '',
      process: existing.process ?? '',
      noAccidentTarget: existing.noAccidentTarget?.toString() ?? '',
      accidentTarget: existing.accidentTarget?.toString() ?? '',
      lawsTarget: existing.lawsTarget?.toString() ?? '',
      etcTarget: existing.etcTarget?.toString() ?? '',
    });
    // 아직 철수 안 한 현장만 선택 상태로
    setSiteIds(existing.sites.filter((s) => !s.endDate).map((s) => s.siteId));
  }, [existing]);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const toggleSite = (sid: string) =>
    setSiteIds((s) => (s.includes(sid) ? s.filter((x) => x !== sid) : [...s, sid]));

  /** 목표 문자열 → 숫자 (빈 값은 안 보냄) */
  const numField = (v: string) => (v.trim() === '' ? undefined : Number(v));

  async function save() {
    setError('');
    if (!form.businessNo || !form.name) {
      setError(t('contractor.form.required'));
      return;
    }
    setSaving(true);
    try {
      const email =
        form.emailLocal && form.emailDomain !== 'direct'
          ? `${form.emailLocal}@${form.emailDomain}`
          : undefined;
      const payload: Record<string, unknown> = {
        name: form.name,
        businessNo: form.businessNo,
        ...(form.representative ? { representative: form.representative } : {}),
        ...(form.phone ? { phone: form.phone } : {}),
        ...(email ? { email } : {}),
        ...(form.loginId ? { loginId: form.loginId } : {}),
        ...(form.zipcode ? { zipcode: form.zipcode } : {}),
        ...(form.addr1 ? { addr1: form.addr1 } : {}),
        ...(form.addr2 ? { addr2: form.addr2 } : {}),
        ...(form.slogan ? { slogan: form.slogan } : {}),
        ...(form.process ? { process: form.process } : {}),
        noAccidentTarget: numField(form.noAccidentTarget),
        accidentTarget: numField(form.accidentTarget),
        lawsTarget: numField(form.lawsTarget),
        etcTarget: numField(form.etcTarget),
        // 현장 참여 — 항상 보낸다(빈 배열이면 전부 철수)
        sites: siteIds.map((sid) => ({ siteId: sid })),
      };
      if (editing && id) await api.patch(`/contractors/${id}`, payload);
      else await api.post('/contractors', { type, ...payload });
      flash(t('common.saved'));
      nav(listPath);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(
        code === 'CONTRACTOR_BUSINESS_NO_DUPLICATED'
          ? t('contractor.form.businessNoDuplicated')
          : code === 'VALIDATION_FAILED'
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
      <div className="mx-auto flex max-w-4xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        {[0, 1].map((i) => <div key={i} className="panel h-40 animate-pulse" />)}
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-3">
      <FormHeader
        title={`${t(type === 'above' ? 'contractor.aboveTitle' : 'contractor.underTitle')} · ${
          editing ? t('common.edit') : t('common.register')
        }`}
        description={t('contractor.form.guide')}
      />
      <Banner tone="error">{error}</Banner>

      <FormSection title={t('form.basic')} description={t('contractor.form.noPasswordNote')}>
        <Row>
          <TextField label={t('contractor.form.loginId')} value={form.loginId} onChange={(v) => set('loginId', v)} disabled={editing} hint={editing ? t('contractor.form.idLocked') : undefined} />
          <TextField label={t('contractor.form.businessNo')} required value={form.businessNo} onChange={(v) => set('businessNo', v)} maxLength={12} placeholder="000-00-00000" />
          <TextField label={t('contractor.form.name')} required value={form.name} onChange={(v) => set('name', v)} />
        </Row>
        <Row>
          <TextField label={t('contractor.form.representative')} required value={form.representative} onChange={(v) => set('representative', v)} />
          <TextField label={t('contractor.form.phone')} value={form.phone} onChange={(v) => set('phone', v)} maxLength={13} />
        </Row>
        <EmailField
          label={t('contractor.form.email')}
          local={form.emailLocal}
          domain={form.emailDomain}
          onChange={({ local, domain }) => setForm((f) => ({ ...f, emailLocal: local, emailDomain: domain }))}
        />
        <AddressField
          label={t('contractor.form.address')}
          zipcode={form.zipcode}
          addr1={form.addr1}
          addr2={form.addr2}
          onChange={(v) => setForm((f) => ({ ...f, ...v }))}
        />
        <FileField label={t('contractor.form.license')} value={license} onChange={setLicense} accept="image/*,.pdf" />
        <TextField label={t('contractor.form.slogan')} value={form.slogan} onChange={(v) => set('slogan', v)} />
        {type === 'under' && (
          <TextAreaField label={t('contractor.form.process')} value={form.process} onChange={(v) => set('process', v)} rows={3} />
        )}
      </FormSection>

      {/* ── 안전 목표 4종 ── */}
      <FormSection title={t('contractor.form.targetTitle')} description={t('contractor.form.targetDesc')}>
        <Row cols={4}>
          <TextField label={t('contractor.form.noAccidentTarget')} type="number" value={form.noAccidentTarget} onChange={(v) => set('noAccidentTarget', v)} />
          <TextField label={t('contractor.form.incidentTarget')} type="number" value={form.accidentTarget} onChange={(v) => set('accidentTarget', v)} />
          <TextField label={t('contractor.form.regulationTarget')} type="number" value={form.lawsTarget} onChange={(v) => set('lawsTarget', v)} />
          <TextField label={t('contractor.form.etcTarget')} type="number" value={form.etcTarget} onChange={(v) => set('etcTarget', v)} />
        </Row>
      </FormSection>

      {/* ── 현장 참여 — 이 업체가 들어가는 현장 (백엔드 sites[]) ── */}
      <FormSection title={t('contractor.form.sitesTitle')} description={t('contractor.form.sitesDesc')}>
        {allSites.length === 0 ? (
          <p className="text-muted-foreground py-4 text-center text-xs">{t('contractor.form.noSites')}</p>
        ) : (
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {allSites.map((s) => {
              const on = siteIds.includes(s.id);
              return (
                <label
                  key={s.id}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition',
                    on ? 'border-primary bg-primary-soft' : 'border-border hover:bg-secondary',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggleSite(s.id)}
                    className="accent-primary size-3.5"
                  />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                </label>
              );
            })}
          </div>
        )}
      </FormSection>

      <FormActions onCancel={() => nav(listPath)} onSave={() => void save()} saving={saving} />
    </div>
  );
}

export const AboveForm = () => <ContractorForm type="above" />;
export const UnderForm = () => <ContractorForm type="under" />;
export { SelectField };
