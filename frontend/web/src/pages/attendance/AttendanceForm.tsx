import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import {
  Banner, FormActions, FormHeader, FormSection, Row, SelectField, TextField,
} from '@/components/form';
import { flash } from '@/store/store';
import { useList, useOne } from '@/store/useList';
import { api, ApiError } from '@/api';

/**
 * ── 출역 등록·수정 (실 API) ────────────────────────────────────────────────
 * ⚠️ 원본 `/admin/aboveattendance/insert`는 **하수급사 권한 전용**이라 관리자 세션으로
 * 302가 떠서 확보하지 못했다. 그래서 이 화면은 **목록 컬럼에서 역설계**한 것이다
 * (구분·외국인·고령자·남자·여자·기타·신규·합계).
 *
 * ⚠️ **하루치 3구분을 한 번에 저장한다** (`POST /attendances`, upsert).
 * (현장·날짜·구분)이 유니크 키라, 같은 날 같은 현장을 다시 저장하면 새 행이 아니라 **정정**이다.
 * 그래서 수정 화면은 그 날의 3구분을 모두 불러와 채운 뒤 통째로 다시 보낸다 —
 * 백엔드에 PATCH가 없다(있으면 구분 하나만 고쳐 반쪽 데이터가 된다).
 * ─────────────────────────────────────────────────────────────────────────
 */
const GROUPS = ['worker', 'manager', 'engineer'] as const;
type Group = (typeof GROUPS)[number];
const FIELDS = ['foreigner', 'elderly', 'male', 'female', 'other', 'newcomer'] as const;
type Field = (typeof FIELDS)[number];
/** 셀 헤더용 i18n 키 — newcomer는 컬럼명이 'new'다 */
const HEADER: Record<Field, string> = {
  foreigner: 'foreigner', elderly: 'elderly', male: 'male', female: 'female', other: 'other', newcomer: 'new',
};

interface CountRow { group: Group; foreigner: number; elderly: number; male: number; female: number; other: number; newcomer: number }
const blankRows = (): CountRow[] =>
  GROUPS.map((g) => ({ group: g, foreigner: 0, elderly: 0, male: 0, female: 0, other: 0, newcomer: 0 }));

export default function AttendanceForm() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();
  const editing = Boolean(id);

  const { rows: sites } = useList<{ id: string; name: string }>('/sites', { active: 'true' });
  // 수정: :id로 그 행의 (현장·날짜)를 먼저 얻는다
  const { data: anchor, loading: loadingAnchor } = useOne<{ siteId: string; workDate: string }>(
    editing && id ? `/attendances/${id}` : null,
  );

  const [siteId, setSiteId] = useState('');
  const [workDate, setWorkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<CountRow[]>(blankRows);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // 수정 데이터가 도착하면 그 (현장·날짜)의 3구분을 모두 불러와 폼을 채운다.
  // (등록 화면에선 anchor가 없어 이 요청 자체가 나가지 않는다 — 빈 경로 조회를 피한다)
  useEffect(() => {
    if (!anchor) return;
    setSiteId(anchor.siteId);
    setWorkDate(anchor.workDate);
    let alive = true;
    const qs = `?siteId=${anchor.siteId}&from=${anchor.workDate}&to=${anchor.workDate}&size=10`;
    api
      .get<{ rows: (CountRow & { group: Group })[] }>(`/attendances${qs}`)
      .then((page) => {
        if (!alive) return;
        const day = page.rows ?? [];
        setRows(GROUPS.map((g) => {
          const hit = day.find((d) => d.group === g);
          return {
            group: g,
            foreigner: hit?.foreigner ?? 0, elderly: hit?.elderly ?? 0,
            male: hit?.male ?? 0, female: hit?.female ?? 0,
            other: hit?.other ?? 0, newcomer: hit?.newcomer ?? 0,
          };
        }));
      })
      .catch(() => {/* 그날 데이터를 못 받으면 빈 3행으로 둔다 */});
    return () => { alive = false; };
  }, [anchor]);

  const num = (v: string) => Math.max(0, Number(v) || 0);
  const totalOf = (r: CountRow) => r.male + r.female + r.other;

  async function save() {
    setError('');
    if (!siteId || !workDate) {
      setError(t('attendance.form.required'));
      return;
    }
    setSaving(true);
    try {
      await api.post('/attendances', {
        siteId,
        workDate,
        rows: rows.map((r) => ({
          group: r.group,
          male: r.male, female: r.female, other: r.other,
          foreigner: r.foreigner, elderly: r.elderly, newcomer: r.newcomer,
        })),
      });
      flash(t('common.saved'));
      nav('/attendance');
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

  if (editing && loadingAnchor) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        <div className="panel h-52 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-3">
      <FormHeader
        title={`${t('attendance.title')} · ${editing ? t('common.edit') : t('common.register')}`}
        description={t('attendance.form.guide')}
      />
      <Banner tone="error">{error}</Banner>

      <FormSection title={t('form.basic')}>
        <Row cols={2}>
          {/* 현장·날짜는 유니크 키 — 수정 땐 잠근다(바꾸면 다른 날의 정정이 아니라 신규가 된다) */}
          <SelectField
            label={t('filter.site')}
            required
            value={siteId}
            onChange={setSiteId}
            disabled={editing}
            options={sites.map((s) => ({ value: s.id, label: s.name }))}
          />
          <TextField label={t('attendance.form.workDate')} required type="date" value={workDate} onChange={setWorkDate} disabled={editing} />
        </Row>
      </FormSection>

      <FormSection title={t('attendance.form.countsTitle')} description={t('attendance.form.countsDesc')}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground bg-secondary/50 border-b">
                <th className="px-2 py-2 text-left text-xs font-medium">{t('attendance.columns.type')}</th>
                {FIELDS.map((k) => (
                  <th key={k} className="w-24 px-2 py-2 text-right text-xs font-medium">
                    {t(`attendance.columns.${HEADER[k]}`)}
                  </th>
                ))}
                <th className="w-24 px-2 py-2 text-right text-xs font-medium">{t('attendance.columns.total')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.group} className="border-b last:border-0">
                  <td className="px-2 py-1.5 text-xs font-medium">
                    {t(`dashboard.attendance.series.${r.group}`)}
                  </td>
                  {FIELDS.map((k) => (
                    <td key={k} className="px-2 py-1.5">
                      <input
                        type="number"
                        min={0}
                        value={r[k]}
                        aria-label={`${t(`dashboard.attendance.series.${r.group}`)} ${t(`attendance.columns.${HEADER[k]}`)}`}
                        onChange={(e) =>
                          setRows((p) => p.map((x, j) => (j === i ? { ...x, [k]: num(e.target.value) } : x)))
                        }
                        className="bg-card focus:border-ring focus:ring-ring/15 h-9 w-full rounded-lg border px-2 text-right text-sm outline-none focus:ring-2"
                      />
                    </td>
                  ))}
                  {/* 합계는 남+여+기타 자동 — 손으로 넣으면 내역과 어긋난다 */}
                  <td className="px-2 py-1.5 text-right text-sm font-bold tabular-nums">{totalOf(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FormSection>

      <FormActions onCancel={() => nav('/attendance')} onSave={() => void save()} saving={saving} />
    </div>
  );
}
