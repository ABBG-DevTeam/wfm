import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';

import { Banner, FormActions, FormHeader, FormSection, inputCls } from '@/components/form';
import { EmptyState } from '@/components/ui/primitives';
import { EVALUATION_CLASSES } from '@/domain/codes';
import { flash } from '@/store/store';
import { useOne } from '@/store/useList';
import { api, ApiError } from '@/api';
import { cn } from '@/lib/utils';

/**
 * ── 평가표 상세 = 진단 항목 마스터 (실 API) ────────────────────────────────
 * 가디언 `/admin/evaluation/view/{id}` 재구축.
 *
 * 진단 등록에서 고르는 **분류·항목·배점이 전부 여기서 정의된다.** 현장 등록에서
 * 이 표를 가점표/감점표로 배정하면 그 현장의 진단이 이 항목들을 쓴다.
 *
 * ⚠️ **저장은 표 전체를 한 번에 보낸다** (`PUT /evaluations/:id/items`).
 * 백엔드 DTO가 40행을 통째로 받도록 설계돼 있다 — 행마다 왕복하면 중간 실패 시
 * 반만 저장된 표가 남는다. 그래서 셀을 바로 편집하고 아래 [저장]으로 한 번에 커밋한다.
 *
 * ⚠️ **가점/감점은 표 단위 속성이다.** 항목마다 고르는 게 아니라 표 전체가 가점이거나
 * 감점이다(생성 시 확정). 그래서 헤더에 배지로만 보여준다.
 *
 * ⚠️ **배점은 소수다(0.1~0.25).** step="0.01", 정수로 반올림하면 안 된다.
 *
 * 분류(class)는 **코드(EVALUATION_CLASSES)로 식별**한다. 백엔드는 분류를 표마다 동적으로
 * 저장하지만, 우리는 코드↔분류를 1:1로 맞춰 화면 드롭다운과 정합을 유지한다.
 * 항목은 분류의 **id**를 참조하므로, 저장 시 코드→id를 만들어(신규는 임시 uuid) 함께 보낸다.
 * 로드된 분류는 통째로 다시 실어 in-use 분류가 조용히 사라지지 않게 한다.
 * ─────────────────────────────────────────────────────────────────────────
 */
interface ApiClass {
  id: string;
  code: string | null;
  name: string;
  sortOrder: number;
}
interface ApiItem {
  id: string;
  classId: string;
  no: number;
  name: string;
  detail: string | null;
  point: number;
}
interface ApiEvaluation {
  id: string;
  name: string;
  pointType: 'plus' | 'minus';
  itemCount: number;
  classes: ApiClass[];
  items: ApiItem[];
}

/** 편집 행 — 분류는 코드로 잡는다(빈 문자열 = 미지정). */
interface Row {
  key: string;
  id?: string; // 기존 항목이면 실제 id (스냅샷·이력 보존을 위해 유지)
  classCode: string;
  name: string;
  detail: string;
  point: string; // 입력 중엔 문자열, 저장 시 Number
}

const classLabelKey = (code: string) => EVALUATION_CLASSES.find((c) => c.value === code)?.key ?? '';

export default function EvaluationDetail() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();

  const { data, loading, errorCode } = useOne<ApiEvaluation>(id ? `/evaluations/${id}` : null);

  const [rows, setRows] = useState<Row[]>([]);
  // 로드된 분류 원본 — 저장 시 그대로 실어 in-use 분류가 사라지지 않게 한다
  const [loadedClasses, setLoadedClasses] = useState<ApiClass[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    setLoadedClasses(data.classes);
    const idToCode = new Map(data.classes.map((c) => [c.id, c.code ?? '']));
    const items = [...data.items].sort((a, b) => a.no - b.no);
    const filled: Row[] = items.map((it) => ({
      key: it.id,
      id: it.id,
      classCode: idToCode.get(it.classId) ?? '',
      name: it.name,
      detail: it.detail ?? '',
      point: String(it.point),
    }));
    // 원본처럼 문항 수만큼 빈 행을 채워 둔다 (이미 채운 항목이 더 많으면 그대로 둔다)
    const target = Math.max(data.itemCount, filled.length);
    while (filled.length < target) {
      filled.push({ key: crypto.randomUUID(), classCode: '', name: '', detail: '', point: '' });
    }
    setRows(filled);
    setError('');
  }, [data]);

  const filledCount = useMemo(() => rows.filter((r) => r.name.trim()).length, [rows]);

  const setRow = (key: string, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const clearRow = (key: string) => setRow(key, { classCode: '', name: '', detail: '', point: '' });

  const addRow = () =>
    setRows((prev) => [...prev, { key: crypto.randomUUID(), classCode: '', name: '', detail: '', point: '' }]);

  async function save() {
    if (!id) return;
    setError('');

    // 이름이 있는 행만 실제 항목으로 본다
    const active = rows.filter((r) => r.name.trim());
    for (const r of active) {
      const p = Number(r.point);
      if (!r.classCode || !(p > 0)) {
        setError(t('evaluation.form.rowIncomplete'));
        return;
      }
    }

    // 코드 → 분류 id. 로드된 분류는 그대로 유지하고, 화면에서 새로 쓰인 코드만 임시 uuid로 만든다.
    const byCode = new Map(loadedClasses.filter((c) => c.code).map((c) => [c.code as string, c]));
    const usedCodes = new Set(active.map((r) => r.classCode));
    const classesOut = loadedClasses.map((c) => ({
      id: c.id,
      code: c.code ?? undefined,
      name: c.name,
      sortOrder: c.sortOrder,
    }));
    const codeToId = new Map<string, string>();
    loadedClasses.forEach((c) => {
      if (c.code) codeToId.set(c.code, c.id);
    });
    let sort = classesOut.length;
    for (const code of usedCodes) {
      if (byCode.has(code)) continue;
      const newId = crypto.randomUUID();
      codeToId.set(code, newId);
      classesOut.push({ id: newId, code, name: t(classLabelKey(code)) || code, sortOrder: sort++ });
    }

    const itemsOut = active.map((r, i) => ({
      ...(r.id ? { id: r.id } : {}),
      classId: codeToId.get(r.classCode) as string,
      no: i + 1,
      name: r.name.trim(),
      ...(r.detail.trim() ? { detail: r.detail.trim() } : {}),
      // 배점은 소수 둘째 자리까지 — 백엔드가 maxDecimalPlaces:2로 막는다.
      // 0.203 같은 세 자리를 그대로 보내면 opaque 400이 나므로 여기서 맞춰 자른다.
      point: Math.round(Number(r.point) * 100) / 100,
    }));

    setSaving(true);
    try {
      await api.put(`/evaluations/${id}/items`, { classes: classesOut, items: itemsOut });
      flash(t('common.saved'));
      nav('/evaluation');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(
        code === 'EVALUATION_CLASS_IN_USE'
          ? t('evaluation.form.classInUse')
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

  if (loading) {
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-3">
        <div className="bg-secondary h-7 w-64 animate-pulse rounded" />
        <div className="panel h-96 animate-pulse" />
      </div>
    );
  }

  if (errorCode) {
    const notFound = errorCode === 'NOT_FOUND' || errorCode === 'EVALUATION_NOT_FOUND';
    return (
      <div className="mx-auto flex max-w-5xl flex-col">
        <EmptyState
          title={notFound ? t('common.notFoundTitle') : t('common.errorLoad')}
          hint={notFound ? t('common.notFoundHint') : t('common.errorRetryHint')}
        />
      </div>
    );
  }

  const isPlus = data?.pointType === 'plus';

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <FormHeader
        title={data?.name ?? ''}
        description={t('evaluation.form.detailGuide', { filled: filledCount, total: rows.length })}
        badge={
          <span
            className={cn(
              'inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-semibold',
              isPlus
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                : 'bg-red-500/15 text-red-700 dark:text-red-400',
            )}
          >
            {t(isPlus ? 'diagnostic.increase' : 'diagnostic.deducted')}
          </span>
        }
      />
      <Banner tone="error">{error}</Banner>

      <FormSection
        title={t('evaluation.form.itemsTitle')}
        description={t('evaluation.form.itemsDesc')}
        action={
          <button
            type="button"
            onClick={addRow}
            className="hover:bg-secondary inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition"
          >
            <Plus className="size-3.5" aria-hidden />
            {t('form.addRow')}
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground bg-secondary/50 border-b">
                <th className="w-12 px-2 py-2 text-left text-xs font-medium">{t('common.no')}</th>
                <th className="w-44 px-2 py-2 text-left text-xs font-medium">{t('evaluation.form.class')}</th>
                <th className="px-2 py-2 text-left text-xs font-medium">{t('evaluation.form.content')}</th>
                <th className="px-2 py-2 text-left text-xs font-medium">{t('evaluation.form.detail')}</th>
                <th className="w-24 px-2 py-2 text-right text-xs font-medium">{t('evaluation.form.point')}</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const empty = !row.name.trim();
                return (
                  <tr key={row.key} className={cn('border-b last:border-0', empty && 'text-muted-foreground')}>
                    <td className="px-2 py-1.5 text-xs tabular-nums">{i + 1}</td>

                    <td className="px-2 py-1.5">
                      <select
                        value={row.classCode}
                        aria-label={t('evaluation.form.class')}
                        onChange={(e) => setRow(row.key, { classCode: e.target.value })}
                        className={inputCls}
                      >
                        <option value="">{t('common.select')}</option>
                        {EVALUATION_CLASSES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {t(c.key)}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-2 py-1.5">
                      <input
                        value={row.name}
                        aria-label={t('evaluation.form.content')}
                        onChange={(e) => setRow(row.key, { name: e.target.value })}
                        className={inputCls}
                      />
                    </td>

                    <td className="px-2 py-1.5">
                      <input
                        value={row.detail}
                        aria-label={t('evaluation.form.detail')}
                        onChange={(e) => setRow(row.key, { detail: e.target.value })}
                        className={inputCls}
                      />
                    </td>

                    <td className="px-2 py-1.5 text-right">
                      {/* step 0.01 — 배점이 0.1·0.15·0.25 같은 소수라 정수 입력으로 막으면 안 된다 */}
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.point}
                        aria-label={t('evaluation.form.point')}
                        onChange={(e) => setRow(row.key, { point: e.target.value })}
                        className={cn(inputCls, 'text-right')}
                      />
                    </td>

                    <td className="px-2 py-1.5">
                      {!empty && (
                        <button
                          type="button"
                          onClick={() => clearRow(row.key)}
                          aria-label={t('form.deleteRow')}
                          className="text-muted-foreground hover:text-destructive grid size-8 place-items-center rounded-md transition"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </FormSection>

      <FormActions onCancel={() => nav('/evaluation')} onSave={() => void save()} saving={saving} saveLabel={t('common.save')} />
      <span className="sr-only">{id}</span>
    </div>
  );
}
