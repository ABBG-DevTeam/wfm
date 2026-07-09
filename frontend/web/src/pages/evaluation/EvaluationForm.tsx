import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { Banner, FormActions, FormHeader, FormSection, Row, TextField } from '@/components/form';
import { flash } from '@/store/store';
import { useOne } from '@/store/useList';
import { api, ApiError } from '@/api';
import { cn } from '@/lib/utils';

/**
 * ── 평가표 등록·수정 (실 API) ─────────────────────────────────────────────
 * 원본 `/admin/evaluation/insert`는 필드가 적다 — **진단명 · 가점/감점 · 문항 수**.
 * **항목·배점은 저장 후 상세 화면에서 채운다.** 그래서 등록하면 곧장 상세로 보낸다.
 *
 * ⚠️ **가점/감점(pointType)은 표 단위 속성이고 생성 시에만 정한다.**
 * 항목마다 다시 고르는 게 아니다 — 가점표의 모든 항목은 가점이다. 한 번 만들면
 * 이미 이 표를 배정한 현장·진단이 생기므로 **수정에서는 바꾸지 못한다**(백엔드 Update가 안 받는다).
 * ─────────────────────────────────────────────────────────────────────────
 */
interface EvaluationDetailDto {
  id: string;
  name: string;
  pointType: 'plus' | 'minus';
  itemCount: number;
  description: string | null;
}

export default function EvaluationForm() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();
  const editing = Boolean(id);

  const { data: existing, loading: loadingExisting } = useOne<EvaluationDetailDto>(
    editing && id ? `/evaluations/${id}` : null,
  );

  const [form, setForm] = useState({ name: '', pointType: 'plus' as 'plus' | 'minus', itemCount: '40' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!existing) return;
    setForm({
      name: existing.name,
      pointType: existing.pointType,
      itemCount: String(existing.itemCount ?? 40),
    });
  }, [existing]);

  async function save() {
    setError('');
    if (!form.name || !form.itemCount) {
      setError(t('evaluation.form.required'));
      return;
    }
    const itemCount = Number(form.itemCount);
    if (!(itemCount >= 1 && itemCount <= 200)) {
      setError(t('evaluation.form.countRange'));
      return;
    }
    setSaving(true);
    try {
      if (editing && id) {
        // pointType은 안 보낸다 — 표 단위 불변값이라 수정 대상이 아니다
        await api.patch(`/evaluations/${id}`, { name: form.name, itemCount });
        flash(t('common.saved'));
        nav(`/evaluation/${id}`);
      } else {
        const created = await api.post<{ id: string }>('/evaluations', {
          name: form.name,
          pointType: form.pointType,
          itemCount,
        });
        flash(t('common.saved'));
        // 항목은 상세에서 채운다 — 방금 만든 표로 데려간다
        nav(`/evaluation/${created.id}`);
      }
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
      <div className="mx-auto flex max-w-2xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        <div className="panel h-40 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <FormHeader
        title={`${t('evaluation.title')} · ${editing ? t('common.edit') : t('common.register')}`}
        description={t('evaluation.form.insertGuide')}
      />
      <Banner tone="error">{error}</Banner>

      <FormSection title={t('evaluation.form.info')}>
        <TextField label={t('evaluation.form.name')} required value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} />

        {/* 가점표/감점표 — 생성 시에만 정한다. 수정에서는 읽기 전용 배지. */}
        <div className="flex min-w-0 flex-col">
          <span className="text-muted-foreground mb-1 text-2xs font-medium">
            {t('evaluation.form.pointType')}
            {!editing && <span className="text-destructive"> *</span>}
          </span>
          {editing ? (
            <div className="flex h-[var(--control-h)] items-center">
              <span
                className={cn(
                  'text-xs font-semibold',
                  form.pointType === 'plus'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400',
                )}
              >
                {t(form.pointType === 'plus' ? 'diagnostic.increase' : 'diagnostic.deducted')}
              </span>
              <span className="text-muted-foreground ml-2 text-2xs">{t('evaluation.form.pointTypeLocked')}</span>
            </div>
          ) : (
            <div className="flex gap-1.5">
              {(['plus', 'minus'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, pointType: p }))}
                  aria-pressed={form.pointType === p}
                  className={cn(
                    'h-[var(--control-h)] flex-1 rounded-md border text-xs font-semibold transition',
                    form.pointType === p
                      ? p === 'plus'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-red-600 bg-red-600 text-white'
                      : 'hover:bg-secondary',
                  )}
                >
                  {t(p === 'plus' ? 'diagnostic.increase' : 'diagnostic.deducted')}
                </button>
              ))}
            </div>
          )}
        </div>

        <Row cols={2}>
          <TextField label={t('evaluation.form.questionCount')} required type="number" value={form.itemCount} onChange={(v) => setForm((f) => ({ ...f, itemCount: v }))} hint={t('evaluation.form.countHint')} />
        </Row>
      </FormSection>

      <FormActions onCancel={() => nav('/evaluation')} onSave={() => void save()} saving={saving} />
    </div>
  );
}
