import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';

import {
  AddressField, Banner, Field, FileField, FormActions, FormHeader, FormSection,
  Row, SelectField, TextAreaField, TextField, inputCls,
} from '@/components/form';
import { DOCUMENT_TYPES, DUTIES } from '@/domain/codes';
import { flash } from '@/store/store';
import { useList, useOne } from '@/store/useList';
import { api, ApiError } from '@/api';

/**
 * ── 현장 등록·수정 (실 API) ───────────────────────────────────────────────
 * 가디언 `/admin/field/insert` · `/admin/field/update/{id}` 재구축.
 *
 * **이 시스템의 설정 중심이다.** 여기서 두 가지가 결정된다:
 *  1) **진단표 배정** — 가점표·감점표. 진단 등록의 분류·항목·배점이 이 표를 따른다.
 *  2) **직무별 필수 서류 정의** — 서류명 + 유효기간 + 직무.
 *     기술인 서류상태(🔴🟡🟢)가 이 정의로 판정된다.
 *
 * 백엔드 매핑:
 *   diagnosisPlus/Minus → evaluationPlusId/MinusId
 *   docs[{documentType, jobType}] → requiredDocs[{validity, duty}]
 *     (DOCUMENT_TYPES 코드가 곧 백엔드 validity 코드다 — original/m1/m3…)
 *
 * ⚠️ **라인 편집 UI는 아직 없다.** 상세엔 라인이 보이지만 이 폼엔 편집기가 없어서,
 * 수정 시 `lines`를 **보내지 않는다**(백엔드가 undefined면 기존 라인을 보존한다).
 * ─────────────────────────────────────────────────────────────────────────
 */
interface RequiredDoc {
  key: string;
  name: string;
  documentType: string; // = 백엔드 validity
  jobType: string; // = 백엔드 duty
}

interface SiteDetail {
  code: string;
  name: string;
  startDate: string;
  endDate: string | null;
  orderer: string | null;
  aboveContractorId: string | null;
  evaluationPlusId: string | null;
  evaluationMinusId: string | null;
  overview: string | null;
  content: string | null;
  zipcode: string | null;
  addr1: string | null;
  addr2: string | null;
  requiredDocs: { id: string; duty: string; docName: string; validity: string }[];
}

const emptyForm = {
  code: '', name: '', startDate: '', endDate: '', orderer: '',
  aboveContractorId: '', overview: '', content: '',
  diagnosisPlus: '', diagnosisMinus: '',
  zipcode: '', addr1: '', addr2: '',
};

export default function FieldForm() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();
  const editing = Boolean(id);

  // ── 옵션 실데이터 ──
  const { rows: evals } = useList<{ id: string; name: string; pointType: 'plus' | 'minus' }>('/evaluations');
  const { rows: aboves } = useList<{ id: string; name: string }>('/contractors', { type: 'above' });
  const plusTables = evals.filter((e) => e.pointType === 'plus').map((e) => ({ value: e.id, label: e.name }));
  const minusTables = evals.filter((e) => e.pointType === 'minus').map((e) => ({ value: e.id, label: e.name }));
  const aboveOptions = aboves.map((a) => ({ value: a.id, label: a.name }));

  // ── 수정 시 기존값 로드 ──
  const { data: existing, loading: loadingExisting } = useOne<SiteDetail>(editing && id ? `/sites/${id}` : null);

  const [form, setForm] = useState(emptyForm);
  const [docs, setDocs] = useState<RequiredDoc[]>([]);
  const [image, setImage] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // 로드된 현장으로 폼을 채운다 — useState 초기화는 1회뿐이라 useEffect로 반영
  useEffect(() => {
    if (!existing) return;
    setForm({
      code: existing.code,
      name: existing.name,
      startDate: existing.startDate ?? '',
      endDate: existing.endDate ?? '',
      orderer: existing.orderer ?? '',
      aboveContractorId: existing.aboveContractorId ?? '',
      overview: existing.overview ?? '',
      content: existing.content ?? '',
      diagnosisPlus: existing.evaluationPlusId ?? '',
      diagnosisMinus: existing.evaluationMinusId ?? '',
      zipcode: existing.zipcode ?? '',
      addr1: existing.addr1 ?? '',
      addr2: existing.addr2 ?? '',
    });
    setDocs(
      existing.requiredDocs.map((d) => ({
        key: d.id,
        name: d.docName,
        documentType: d.validity,
        jobType: d.duty,
      })),
    );
  }, [existing]);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  function addDoc() {
    setDocs((d) => [...d, { key: crypto.randomUUID(), name: '', documentType: '', jobType: '' }]);
  }
  function updateDoc(key: string, patch: Partial<RequiredDoc>) {
    setDocs((d) => d.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  }

  async function save() {
    setError('');
    if (!form.code || !form.name || !form.startDate) {
      setError(t('field.form.required'));
      return;
    }
    if (docs.some((d) => !d.name || !d.documentType || !d.jobType)) {
      setError(t('field.form.docIncomplete'));
      return;
    }
    setSaving(true);
    try {
      // 빈 값은 보내지 않는다 — 백엔드 IsOptional·IsUUID가 ''를 400으로 잡는다
      const payload: Record<string, unknown> = {
        code: form.code,
        name: form.name,
        startDate: form.startDate,
        ...(form.endDate ? { endDate: form.endDate } : {}),
        ...(form.orderer ? { orderer: form.orderer } : {}),
        ...(form.aboveContractorId ? { aboveContractorId: form.aboveContractorId } : {}),
        ...(form.diagnosisPlus ? { evaluationPlusId: form.diagnosisPlus } : {}),
        ...(form.diagnosisMinus ? { evaluationMinusId: form.diagnosisMinus } : {}),
        ...(form.overview ? { overview: form.overview } : {}),
        ...(form.content ? { content: form.content } : {}),
        ...(form.zipcode ? { zipcode: form.zipcode } : {}),
        ...(form.addr1 ? { addr1: form.addr1 } : {}),
        ...(form.addr2 ? { addr2: form.addr2 } : {}),
        // 필수서류는 이 폼이 편집하므로 항상 보낸다(빈 배열이면 전부 비운다는 뜻)
        requiredDocs: docs.map((d) => ({
          duty: d.jobType,
          docName: d.name,
          validity: d.documentType,
        })),
        // 라인은 이 폼에 편집기가 없다 → 보내지 않아 기존 값을 보존한다
      };

      if (editing && id) await api.patch(`/sites/${id}`, payload);
      else await api.post('/sites', payload);

      flash(t('common.saved'));
      nav('/field');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      // 서버 code로 안내를 고른다 — 사람 문장(서버 message)을 그대로 쓰지 않는다
      setError(
        code === 'SITE_CODE_DUPLICATED'
          ? t('field.form.codeDuplicated')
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

  // 수정 화면인데 아직 로딩 중이면 폼을 그리지 않는다(빈 폼 깜빡임 방지)
  if (editing && loadingExisting) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="panel h-40 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-3">
      <FormHeader
        title={`${t('field.title')} · ${editing ? t('common.edit') : t('common.register')}`}
        description={t('field.form.guide')}
      />
      <Banner tone="error">{error}</Banner>

      <FormSection title={t('form.basic')}>
        <Row>
          <TextField label={t('field.columns.code')} required value={form.code} onChange={(v) => set('code', v)} maxLength={40} />
          <TextField label={t('field.columns.name')} required value={form.name} onChange={(v) => set('name', v)} className="sm:col-span-2" />
        </Row>
        <Row>
          <TextField label={t('field.columns.startDate')} required type="date" value={form.startDate} onChange={(v) => set('startDate', v)} />
          <TextField label={t('field.columns.endDate')} type="date" value={form.endDate} onChange={(v) => set('endDate', v)} />
          <TextField label={t('field.columns.orderer')} value={form.orderer} onChange={(v) => set('orderer', v)} />
        </Row>
        <Row cols={1}>
          <SelectField
            label={t('field.form.aboveContractor')}
            value={form.aboveContractorId}
            onChange={(v) => set('aboveContractorId', v)}
            options={aboveOptions}
            hint={aboveOptions.length === 0 ? t('field.form.noAbove') : undefined}
          />
        </Row>
        <AddressField
          label={t('contractor.form.address')}
          zipcode={form.zipcode}
          addr1={form.addr1}
          addr2={form.addr2}
          onChange={(v) => setForm((f) => ({ ...f, ...v }))}
        />
        <TextAreaField label={t('field.form.overview')} value={form.overview} onChange={(v) => set('overview', v)} rows={3} />
        <TextAreaField label={t('field.form.content')} value={form.content} onChange={(v) => set('content', v)} rows={4} />
        <FileField label={t('field.form.image')} value={image} onChange={setImage} accept="image/*" />
      </FormSection>

      {/* ── 진단표 배정 — 실제 평가표를 부호별로 갈라 보여준다 ── */}
      <FormSection title={t('field.form.diagnosisTitle')} description={t('field.form.diagnosisDesc')}>
        <Row cols={2}>
          <SelectField
            label={t('field.form.diagnosisPlus')}
            value={form.diagnosisPlus}
            onChange={(v) => set('diagnosisPlus', v)}
            options={plusTables}
            hint={plusTables.length === 0 ? t('field.form.noEval') : undefined}
          />
          <SelectField
            label={t('field.form.diagnosisMinus')}
            value={form.diagnosisMinus}
            onChange={(v) => set('diagnosisMinus', v)}
            options={minusTables}
            hint={minusTables.length === 0 ? t('field.form.noEval') : undefined}
          />
        </Row>
      </FormSection>

      {/* ── 직무별 필수 서류 ── */}
      <FormSection
        title={t('field.form.docsTitle')}
        description={t('field.form.docsDesc')}
        action={
          <button
            type="button"
            onClick={addDoc}
            className="bg-card hover:bg-secondary border-border inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition"
          >
            <Plus className="size-3.5" aria-hidden />
            {t('form.addRow')}
          </button>
        }
      >
        {docs.length === 0 ? (
          <p className="text-muted-foreground py-4 text-center text-xs">{t('field.form.docsEmpty')}</p>
        ) : (
          <div className="-mx-4 overflow-x-auto">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>{t('field.form.docName')}</th>
                  <th className="w-40">{t('field.form.docType')}</th>
                  <th className="w-52">{t('field.form.docJobType')}</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.key}>
                    <td>
                      <input
                        value={d.name}
                        aria-label={t('field.form.docName')}
                        onChange={(e) => updateDoc(d.key, { name: e.target.value })}
                        className="field h-8"
                      />
                    </td>
                    <td>
                      <select
                        value={d.documentType}
                        aria-label={t('field.form.docType')}
                        onChange={(e) => updateDoc(d.key, { documentType: e.target.value })}
                        className="field h-8"
                      >
                        <option value="">{t('common.select')}</option>
                        {DOCUMENT_TYPES.map((o) => (
                          <option key={o.value} value={o.value}>{t(o.key)}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        value={d.jobType}
                        aria-label={t('field.form.docJobType')}
                        onChange={(e) => updateDoc(d.key, { jobType: e.target.value })}
                        className="field h-8"
                      >
                        <option value="">{t('common.select')}</option>
                        {DUTIES.map((o) => (
                          <option key={o.value} value={o.value}>{t(o.key)}</option>
                        ))}
                      </select>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => setDocs((x) => x.filter((y) => y.key !== d.key))}
                        aria-label={t('form.deleteRow')}
                        className="text-muted-foreground hover:text-destructive grid size-8 place-items-center rounded-md transition"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FormSection>

      <FormActions onCancel={() => nav('/field')} onSave={() => void save()} saving={saving} />
    </div>
  );
}

/** Field 컴포넌트를 쓰지 않는 곳에서 필요할 수 있어 재노출 */
export { Field };
