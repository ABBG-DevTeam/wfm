import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Loader2, Save, Search, X } from 'lucide-react';

import { EVL_STATUSES, isIndividual, isPlus } from '@/domain/codes';
import { flash } from '@/store/store';
import { useList, useArray } from '@/store/useList';
import { api, ApiError } from '@/api';
import { useScope } from '@/console/scope';
import { cn } from '@/lib/utils';

/**
 * ── 진단 등록 (실 API) ─────────────────────────────────────────────────────
 * 가디언 `/admin/diagnostic/insert` 재구축. **이 시스템에서 가장 복잡한 화면**이다.
 *
 * 단순 폼이 아니라 단계마다 서버를 물어보는 연쇄 구조다:
 *   원도급사 → 현장 → 라인 → 가/감점 구분 → 분류 → 항목(배점) → 건수 → 총점
 *
 * 실제 연쇄 조회 3종:
 *   GET /sites/:id/lines                              (라인)
 *   GET /diagnostics/lookup/classes?siteId=&evlStatus= (현장 배정표의 분류)
 *   GET /diagnostics/lookup/items?classId=             (분류의 항목 + 배점)
 *   GET /engineers/search?keyword=&contractorId=       (개인 진단의 대상 검색)
 *
 * 두 가지가 핵심이다:
 *  1) **진단 대상이 구분에 따라 갈린다.** 업체(COM_*)면 하수급사만, 개인(IND_*)이면
 *     그 하수급사 소속 기술인을 검색해 지정한다.
 *  2) **총점은 사람이 입력하지 않는다.** 항목 배점 × 건수로 서버가 계산한다.
 *     화면의 총점은 미리보기일 뿐 — 저장 시 점수는 안 보낸다(CreateDiagnosticDto).
 *
 * ⚠️ 상위 선택이 바뀌면 하위를 반드시 비운다 — 안 그러면 현장 A의 항목이 현장 B에 붙는다.
 * ─────────────────────────────────────────────────────────────────────────
 */
interface ClassOpt { id: string; name: string }
interface ItemOpt { id: string; no: number; name: string; detail: string | null; point: number }
interface EngineerHit { id: string; name: string; birthDate: string | null; contractorId: string | null }

export default function DiagnosticInsert() {
  const { t } = useTranslation();
  const nav = useNavigate();
  useScope(); // 컨텍스트바 구독(현장 전환 시 재마운트 흐름 유지)

  // ── 단계별 선택 상태 ──
  const [aboveId, setAboveId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [lineId, setLineId] = useState('');
  const [evlStatus, setEvlStatus] = useState('');
  const [classId, setClassId] = useState('');
  const [itemId, setItemId] = useState('');
  const [caseCount, setCaseCount] = useState(1);
  const [subcontractorId, setSubcontractorId] = useState('');
  const [engineer, setEngineer] = useState<EngineerHit | null>(null);
  const [caughtAt, setCaughtAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // ── 옵션 실데이터 ──
  const { rows: aboves } = useList<{ id: string; name: string }>('/contractors', { type: 'above' });
  const { rows: allSites } = useList<{ id: string; name: string; aboveContractorId: string | null }>('/sites', { active: 'true' });
  const { rows: subs } = useList<{ id: string; name: string }>('/contractors', { type: 'under' });
  // 현장은 그 원도급사가 맡은 것만 — site.aboveContractorId로 좁힌다(원본 above→site 연쇄)
  const sites = useMemo(() => allSites.filter((s) => !aboveId || s.aboveContractorId === aboveId), [allSites, aboveId]);

  // ── 연쇄 조회 (상위가 없으면 path=null로 아예 안 부른다) ──
  const { rows: lines } = useArray<{ id: string; name: string }>(siteId ? `/sites/${siteId}/lines` : null);
  const { rows: classes, errorCode: classErr } = useArray<ClassOpt>(
    siteId && evlStatus ? '/diagnostics/lookup/classes' : null,
    { siteId, evlStatus },
  );
  const { rows: items } = useArray<ItemOpt>(classId ? '/diagnostics/lookup/items' : null, { classId });

  // 상위 선택이 바뀌면 하위를 비운다
  useEffect(() => { setSiteId(''); }, [aboveId]);
  useEffect(() => { setLineId(''); setClassId(''); }, [siteId]);
  useEffect(() => { setClassId(''); setEngineer(null); }, [evlStatus]);
  useEffect(() => { setItemId(''); }, [classId]);

  const individual = evlStatus ? isIndividual(evlStatus) : false;
  const plus = evlStatus ? isPlus(evlStatus) : false;
  const item = items.find((c) => c.id === itemId);
  /** 총점 미리보기 = 항목 배점 × 건수. 저장 땐 안 보낸다(서버가 계산). */
  const totalScore = item ? +(item.point * caseCount).toFixed(2) : 0;

  const valid =
    Boolean(aboveId && siteId && evlStatus && classId && itemId && caseCount > 0 && caughtAt) &&
    (individual ? Boolean(engineer) : Boolean(subcontractorId));

  async function submit() {
    setError('');
    if (!valid) {
      setError(t('diagnostic.form.incomplete'));
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        evlStatus,
        siteId,
        aboveContractorId: aboveId,
        itemId,
        caseCount,
        // datetime-local → ISO(UTC). 백엔드는 IsDateString.
        detectedAt: new Date(caughtAt).toISOString(),
        ...(lineId ? { lineId } : {}),
        ...(place ? { place } : {}),
        ...(note ? { note } : {}),
      };
      // 구분이 대상을 강제한다 — IND는 기술인 필수, COM은 하수급사 필수
      if (individual) {
        payload.engineerId = engineer?.id;
        // 소속 하수급사도 함께 — 있으면 대상 업체가 명확해진다
        if (subcontractorId) payload.contractorId = subcontractorId;
      } else {
        payload.contractorId = subcontractorId;
      }
      await api.post('/diagnostics', payload);
      flash(t('common.saved'));
      nav(`/diagnostic?point=${plus ? 'increase' : 'deducted'}`);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(diagError(code, t));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-3">
      <header>
        <h1 className="text-lg font-bold tracking-tight">
          {t('diagnostic.title')} · {t('common.register')}
        </h1>
        <p className="text-muted-foreground mt-0.5 text-xs">{t('diagnostic.form.guide')}</p>
      </header>

      {/* ── 1단계: 대상 현장 ── */}
      <Section step={1} title={t('diagnostic.form.stepSite')}>
        <Row>
          <Select
            label={t('diagnostic.form.above')}
            required
            value={aboveId}
            onChange={setAboveId}
            options={aboves.map((a) => ({ value: a.id, label: a.name }))}
          />
          <Select
            label={t('diagnostic.form.site')}
            required
            value={siteId}
            onChange={setSiteId}
            disabled={!aboveId}
            hint={!aboveId ? t('diagnostic.form.pickAboveFirst') : sites.length === 0 ? t('field.form.noSites') : undefined}
            options={sites.map((s) => ({ value: s.id, label: s.name }))}
          />
          <Select
            label={t('diagnostic.form.line')}
            value={lineId}
            onChange={setLineId}
            disabled={!siteId}
            options={lines.map((l) => ({ value: l.id, label: l.name }))}
          />
        </Row>
      </Section>

      {/* ── 2단계: 진단 구분 (4종) ── */}
      <Section step={2} title={t('diagnostic.form.stepType')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {EVL_STATUSES.map((s) => {
            const active = evlStatus === s.value;
            const positive = isPlus(s.value);
            return (
              <button
                key={s.value}
                type="button"
                onClick={() => setEvlStatus(s.value)}
                aria-pressed={active}
                className={cn(
                  'h-11 rounded-lg border text-xs font-semibold transition',
                  active
                    ? positive
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-red-600 bg-red-600 text-white'
                    : 'bg-card hover:bg-secondary/60',
                )}
              >
                {t(s.key)}
              </button>
            );
          })}
        </div>
      </Section>

      {/* ── 3단계: 항목 · 배점 ── */}
      <Section step={3} title={t('diagnostic.form.stepItem')}>
        {/* 현장에 진단표가 안 붙어 있으면 분류가 안 나온다 — 원인을 짚어 준다 */}
        {classErr === 'SITE_EVALUATION_NOT_ASSIGNED' && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
            {t('diagnostic.form.noEvaluationAssigned')}
          </p>
        )}
        <Row>
          <Select
            label={t('diagnostic.form.category')}
            required
            value={classId}
            onChange={setClassId}
            disabled={!siteId || !evlStatus}
            hint={!evlStatus ? t('diagnostic.form.pickTypeFirst') : undefined}
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Select
            label={t('diagnostic.form.item')}
            required
            value={itemId}
            onChange={setItemId}
            disabled={!classId}
            options={items.map((c) => ({
              value: c.id,
              label: `${c.name} (${plus ? '+' : '−'}${c.point}${t('common.unitOf.point')})`,
            }))}
          />
        </Row>

        <Row>
          <Field label={t('diagnostic.form.count')} required>
            <input
              type="number"
              min={1}
              value={caseCount}
              onChange={(e) => setCaseCount(Math.max(1, Number(e.target.value) || 1))}
              className={inputCls}
            />
          </Field>
          {/* 총점은 계산 결과다 — 손으로 못 고치게 readonly */}
          <Field label={t('diagnostic.form.totalScore')} hint={t('diagnostic.form.autoCalc')}>
            <output
              className={cn(
                'flex h-10 items-center rounded-lg border px-3 text-base font-bold tabular-nums',
                'bg-secondary/50',
                totalScore === 0
                  ? 'text-muted-foreground'
                  : plus
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400',
              )}
            >
              {totalScore === 0 ? '—' : `${plus ? '+' : '−'}${totalScore}`}
            </output>
          </Field>
        </Row>
      </Section>

      {/* ── 4단계: 대상 (구분에 따라 갈림) ── */}
      <Section step={4} title={t('diagnostic.form.stepTarget')}>
        {!evlStatus ? (
          <p className="text-muted-foreground text-xs">{t('diagnostic.form.pickTypeFirst')}</p>
        ) : (
          <>
            <Row>
              <Select
                label={t('diagnostic.form.subcontractor')}
                required
                value={subcontractorId}
                onChange={(v) => {
                  setSubcontractorId(v);
                  setEngineer(null); // 업체가 바뀌면 그 업체 소속이 아닌 기술인은 무효
                }}
                options={subs.map((s) => ({ value: s.id, label: s.name }))}
              />
            </Row>
            {individual && (
              <EngineerPicker
                subcontractorId={subcontractorId}
                value={engineer}
                onChange={setEngineer}
              />
            )}
          </>
        )}
      </Section>

      {/* ── 5단계: 적발 정보 ── */}
      <Section step={5} title={t('diagnostic.form.stepDetail')}>
        <Row>
          <Field label={t('diagnostic.form.detectedAt')} required>
            <input
              type="datetime-local"
              value={caughtAt}
              onChange={(e) => setCaughtAt(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label={t('diagnostic.form.place')}>
            <input value={place} onChange={(e) => setPlace(e.target.value)} className={inputCls} />
          </Field>
        </Row>
        <Field label={t('diagnostic.form.note')}>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={cn(inputCls, 'h-auto resize-none py-2')}
          />
        </Field>
      </Section>

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2 pb-6">
        <button
          type="button"
          onClick={() => nav(-1)}
          className="hover:bg-secondary h-10 rounded-lg border px-4 text-sm font-medium transition"
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          disabled={!valid || saving}
          onClick={() => void submit()}
          className="bg-primary text-primary-foreground inline-flex h-10 items-center gap-1.5 rounded-lg px-5 text-sm font-semibold transition hover:opacity-90 disabled:opacity-45"
        >
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
          {t('common.save')}
        </button>
      </div>
    </div>
  );
}

/** 서버 에러 코드 → 사용자 안내. 진단은 참조·부호 검증이 많아 코드가 다양하다. */
function diagError(code: string, t: (k: string) => string): string {
  switch (code) {
    case 'SITE_EVALUATION_NOT_ASSIGNED':
      return t('diagnostic.form.noEvaluationAssigned');
    case 'DIAGNOSTIC_ITEM_NOT_ASSIGNED':
      return t('diagnostic.form.itemNotAssigned');
    case 'DIAGNOSTIC_ENGINEER_REQUIRED':
      return t('diagnostic.form.engineerRequired');
    case 'DIAGNOSTIC_CONTRACTOR_REQUIRED':
      return t('diagnostic.form.contractorRequired');
    case 'NETWORK_ERROR':
      return t('common.errorNetwork');
    default:
      return t('common.errorSave');
  }
}

/** 기술인 검색 — 개인 진단(IND_*)일 때만 나온다. 하수급사를 고른 뒤 그 소속만 검색된다. */
function EngineerPicker({
  subcontractorId,
  value,
  onChange,
}: {
  subcontractorId: string;
  value: EngineerHit | null;
  onChange: (e: EngineerHit | null) => void;
}) {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const [open, setOpen] = useState(false);
  // 실검색 — 키워드가 있고 업체가 선택됐을 때만 부른다
  const { rows: results } = useArray<EngineerHit>(
    keyword.trim() && subcontractorId ? '/engineers/search' : null,
    { keyword: keyword.trim(), contractorId: subcontractorId },
  );

  if (value) {
    return (
      <div className="bg-secondary/50 mt-3 flex items-center gap-3 rounded-lg border px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{value.name}</p>
          <p className="text-muted-foreground text-xs">{value.birthDate ?? '—'}</p>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={t('common.cancel')}
          className="text-muted-foreground hover:text-foreground grid size-8 place-items-center rounded-md transition"
        >
          <X className="size-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative mt-3">
      <label className="bg-card flex items-center gap-2 rounded-lg border px-3">
        <Search className="text-muted-foreground size-4 shrink-0" aria-hidden />
        <input
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value);
            setOpen(true);
          }}
          disabled={!subcontractorId}
          placeholder={
            subcontractorId ? t('diagnostic.form.searchEngineer') : t('diagnostic.form.pickSubFirst')
          }
          className="h-10 w-full bg-transparent text-sm outline-none disabled:opacity-50"
        />
      </label>

      {open && results.length > 0 && (
        <ul className="bg-card absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border p-1 shadow-lg">
          {results.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(e);
                  setOpen(false);
                  setKeyword('');
                }}
                className="hover:bg-secondary flex w-full items-baseline gap-2 rounded-md px-2.5 py-2 text-left"
              >
                <span className="text-sm font-medium">{e.name}</span>
                <span className="text-muted-foreground text-xs">{e.birthDate ?? ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── 폼 조각 ────────────────────────────────────────────────────────────────

const inputCls =
  'bg-card focus:border-ring focus:ring-ring/15 h-10 w-full rounded-lg border px-3 text-sm outline-none transition focus:ring-2 disabled:opacity-50';

function Section({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <section className="bg-card rounded-xl border p-4">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
        <span className="bg-primary text-primary-foreground grid size-5 place-items-center rounded-full text-[11px]">
          {step}
        </span>
        {title}
      </h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

const Row = ({ children }: { children: React.ReactNode }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{children}</div>
);

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-medium">
        {label}
        {required && <span className="ml-0.5 text-red-600" aria-hidden>*</span>}
      </span>
      {children}
      {hint && <span className="text-muted-foreground text-[11px]">{hint}</span>}
    </div>
  );
}

function Select({
  label,
  required,
  value,
  onChange,
  options,
  disabled,
  hint,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
  hint?: string;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label} required={required} hint={hint}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={inputCls}
      >
        <option value="">{t('common.select')}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
