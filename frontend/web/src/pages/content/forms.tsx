import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Send, Trash2 } from 'lucide-react';

import {
  Banner, FormActions, FormHeader, FormSection,
  Row, SelectField, TextAreaField, TextField, inputCls,
} from '@/components/form';
import { EmptyState } from '@/components/ui/primitives';
import { StatusBadge } from '@/components/FilterSelect';
import { VOC_CATEGORIES, VOC_STATUSES } from '@/domain/codes';
import { flash } from '@/store/store';
import { useArray, useList, useOne } from '@/store/useList';
import { api, ApiError } from '@/api';
import { cn } from '@/lib/utils';

/**
 * 공지 등록·수정 (실 API) — 하수급사 공지 / 기술인 공지가 같은 폼을 쓴다(target으로 구분).
 * ⚠️ 첨부·링크 입력은 뺐다 — 백엔드 공지 모델에 그 필드가 없다(파일은 별도 업로드 도메인).
 * 있는 척 입력란만 두면 저장돼 보이지만 조용히 사라진다.
 */
interface NoticeDto { subject: string; content: string | null; pinned: boolean; writtenAt: string }

export function NoticeForm({ target }: { target: 'under' | 'engineer' }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();
  const editing = Boolean(id);
  const listPath = target === 'under' ? '/notice/under' : '/notice/engineer';

  const { data: existing, loading: loadingExisting } = useOne<NoticeDto>(editing && id ? `/notices/${id}` : null);
  const [form, setForm] = useState({ pinned: false, subject: '', content: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!existing) return;
    setForm({ pinned: existing.pinned, subject: existing.subject, content: existing.content ?? '' });
  }, [existing]);

  async function save() {
    setError('');
    if (!form.subject || !form.content) {
      setError(t('notice.form.required'));
      return;
    }
    setSaving(true);
    try {
      const payload = { subject: form.subject, content: form.content, pinned: form.pinned };
      if (editing && id) await api.patch(`/notices/${id}`, payload);
      else await api.post('/notices', { target, ...payload });
      flash(t('common.saved'));
      nav(listPath);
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
        <div className="panel h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3">
      <FormHeader
        title={`${t(target === 'under' ? 'notice.underTitle' : 'notice.engineerTitle')} · ${
          editing ? t('common.edit') : t('common.register')
        }`}
      />
      <Banner tone="error">{error}</Banner>

      <FormSection title={t('notice.form.info')}>
        {/* 상단 고정 — 현장 공지는 중요한 게 아래로 밀리면 안 읽힌다 */}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={form.pinned}
            onChange={(e) => setForm((f) => ({ ...f, pinned: e.target.checked }))}
            className="size-4 accent-[var(--primary)]"
          />
          <span className="text-xs font-medium">{t('notice.form.pinned')}</span>
        </label>
        <TextField label={t('notice.form.subject')} required value={form.subject} onChange={(v) => setForm((f) => ({ ...f, subject: v }))} />
        <TextAreaField label={t('notice.form.content')} required value={form.content} onChange={(v) => setForm((f) => ({ ...f, content: v }))} rows={8} />
      </FormSection>

      <FormActions onCancel={() => nav(listPath)} onSave={() => void save()} saving={saving} />
    </div>
  );
}

export const UnderNoticeForm = () => <NoticeForm target="under" />;
export const EngineerNoticeForm = () => <NoticeForm target="engineer" />;

/**
 * 자료실 등록·수정 (실 API) — 현장·라인으로 대상 범위를 좁힌다.
 * 라인 옵션은 선택한 현장의 실제 라인이다(현장을 바꾸면 라인을 비운다).
 * ⚠️ 첨부 입력은 뺐다 — 백엔드 자료실 모델에 파일 필드가 없다(별도 업로드 도메인).
 */
interface ReferenceDto { siteId: string | null; lineId: string | null; subject: string; content: string | null }

export function ReferenceForm() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();
  const editing = Boolean(id);

  const { rows: sites } = useList<{ id: string; name: string }>('/sites', { active: 'true' });
  const { data: existing, loading: loadingExisting } = useOne<ReferenceDto>(editing && id ? `/references/${id}` : null);

  const [form, setForm] = useState({ siteId: '', lineId: '', subject: '', content: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // 라인은 선택 현장의 실제 라인 — 현장이 바뀌면 라인 선택을 비운다
  const { rows: lines } = useArray<{ id: string; name: string }>(form.siteId ? `/sites/${form.siteId}/lines` : null);

  useEffect(() => {
    if (!existing) return;
    setForm({ siteId: existing.siteId ?? '', lineId: existing.lineId ?? '', subject: existing.subject, content: existing.content ?? '' });
  }, [existing]);

  const setSite = (v: string) => setForm((f) => ({ ...f, siteId: v, lineId: '' }));

  async function save() {
    setError('');
    if (!form.subject) { setError(t('notice.form.required')); return; }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        subject: form.subject,
        ...(form.content ? { content: form.content } : {}),
        ...(form.siteId ? { siteId: form.siteId } : {}),
        ...(form.lineId ? { lineId: form.lineId } : {}),
      };
      if (editing && id) await api.patch(`/references/${id}`, payload);
      else await api.post('/references', payload);
      flash(t('common.saved'));
      nav('/reference');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(
        code === 'VALIDATION_FAILED'
          ? t('field.form.validationFailed')
          : code === 'NETWORK_ERROR'
            ? t('common.errorNetwork')
            : t('common.errorSave'),
      );
    } finally { setSaving(false); }
  }

  if (editing && loadingExisting) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        <div className="panel h-56 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3">
      <FormHeader title={`${t('reference.title')} · ${editing ? t('common.edit') : t('common.register')}`} />
      <Banner tone="error">{error}</Banner>
      <FormSection title={t('notice.form.info')}>
        <Row cols={2}>
          <SelectField label={t('filter.site')} value={form.siteId} onChange={setSite} options={sites.map((s) => ({ value: s.id, label: s.name }))} />
          <SelectField label={t('filter.line')} value={form.lineId} onChange={(v) => setForm((f) => ({ ...f, lineId: v }))} options={lines.map((l) => ({ value: l.id, label: l.name }))} />
        </Row>
        <TextField label={t('notice.form.subject')} required value={form.subject} onChange={(v) => setForm((f) => ({ ...f, subject: v }))} />
        <TextAreaField label={t('notice.form.content')} value={form.content} onChange={(v) => setForm((f) => ({ ...f, content: v }))} rows={6} />
      </FormSection>
      <FormActions onCancel={() => nav('/reference')} onSave={() => void save()} saving={saving} />
    </div>
  );
}

/**
 * 관리자(조직 멤버) 등록·수정 (실 API, identity `/members`).
 * ⚠️ 계정=사용자라 **이메일이 로그인 식별자**다(원본의 '아이디'). 수정에선 이메일 불변, 역할만 바꾼다.
 * ⚠️ 역할은 백엔드 RBAC(owner/admin/member) — 부여 가능한 건 **안전관리자(admin)·현장담당자(member)**뿐.
 *    조직 관리자(owner)는 이 화면에서 만들거나 바꾸지 않는다(권한상승 방지 — 백엔드가 403).
 */
const ASSIGNABLE_ROLES = [
  { value: 'admin', key: 'code.role.admin' },
  { value: 'member', key: 'code.role.member' },
];

export function ManagerForm() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();
  const editing = Boolean(id);

  // 수정은 단건 GET이 없어 목록에서 찾아 채운다(관리자는 소수라 부담 없다)
  const { rows: members, loading: membersLoading } = useList<{ id: string; email: string; role: string }>('/members');
  const existing = editing ? members.find((m) => m.id === id) : undefined;
  const lockedOwner = existing?.role === 'owner';

  const [form, setForm] = useState({ email: '', password: '', role: 'member' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (existing) setForm((f) => ({ ...f, email: existing.email, role: existing.role }));
  }, [existing]);

  async function save() {
    setError('');
    if (!editing && (!form.email || !form.password)) { setError(t('manager.form.required')); return; }
    // 수정인데 아직 대상이 안 실렸으면 저장 금지 — 안 그러면 role이 기본값('member')로 조용히 강등된다
    if (editing && !existing) { setError(t('common.errorLoad')); return; }
    setSaving(true);
    try {
      if (editing && id) await api.patch(`/members/${id}`, { role: form.role });
      else await api.post('/members', { email: form.email, password: form.password, role: form.role });
      flash(t('common.saved'));
      nav('/manager');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(
        code === 'AUTH_EMAIL_DUPLICATED' ? t('manager.form.emailDuplicated')
          : code === 'AUTH_ROLE_ASSIGN_DENIED' ? t('manager.form.roleDenied')
            : code === 'VALIDATION_FAILED' ? t('field.form.validationFailed')
              : code === 'NETWORK_ERROR' ? t('common.errorNetwork')
                : t('common.errorSave'),
      );
    } finally { setSaving(false); }
  }

  if (editing && membersLoading && !existing) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-3">
        <div className="bg-secondary h-7 w-48 animate-pulse rounded" />
        <div className="panel h-40 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <FormHeader title={`${t('manager.title')} · ${editing ? t('common.edit') : t('common.register')}`} />
      <Banner tone="error">{error}</Banner>
      <FormSection title={t('manager.form.personal')}>
        <TextField label={t('manager.form.email')} required type="email" value={form.email} onChange={(v) => setForm((f) => ({ ...f, email: v }))} disabled={editing} hint={editing ? t('contractor.form.idLocked') : undefined} />
        {!editing && (
          <TextField label={t('manager.form.password')} required type="password" value={form.password} onChange={(v) => setForm((f) => ({ ...f, password: v }))} />
        )}
        <SelectField label={t('manager.form.role')} required value={form.role} onChange={(v) => setForm((f) => ({ ...f, role: v }))} options={ASSIGNABLE_ROLES} disabled={lockedOwner} hint={lockedOwner ? t('manager.form.ownerLocked') : undefined} />
      </FormSection>
      <FormActions onCancel={() => nav('/manager')} onSave={() => void save()} saving={saving} />
    </div>
  );
}

const VOC_STATUS_STYLE: Record<string, string> = {
  new: 'bg-blue-500/15 text-blue-700 dark:text-blue-400',
  received: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  closed: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  canceled: 'bg-secondary text-muted-foreground',
};

/**
 * VOC 상세 (실 API) — **댓글로 응대하는 구조**다(원본 `/admin/voc/comment`).
 *
 * ⚠️ **답변과 상태 변경을 한 번에 보낸다** (`POST /vocs/:id/replies {body, status?}`).
 * 백엔드가 둘을 분리하지 않는다 — "종료했는데 왜 종료했는지 아무도 안 적은" 건을 막으려는 것.
 * 그래서 상태만 바꾸는 버튼은 없고, 상태를 바꾸려면 답변 본문을 함께 남겨야 한다.
 * ─────────────────────────────────────────────────────────────────────────
 */
interface VocComment { id: string; body: string; authorName: string | null; statusChangedTo: string | null; createdAt: string }
interface VocDetail {
  status: string;
  category: string;
  subject: string;
  content: string | null;
  writerName: string | null;
  writerAffiliation: string | null;
  createdAt: string;
  comments: VocComment[];
}

export function VocView() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { id } = useParams();
  const { data: v, loading, errorCode, reload } = useOne<VocDetail>(id ? `/vocs/${id}` : null);

  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // 로드되면 상태 셀렉트를 현재 상태로 맞춘다
  useEffect(() => { if (v) setStatus(v.status); }, [v]);

  async function send() {
    if (!draft.trim() || !id) return;
    setError('');
    setBusy(true);
    try {
      // 상태가 바뀌었을 때만 status를 함께 보낸다
      await api.post(`/vocs/${id}/replies`, {
        body: draft.trim(),
        ...(v && status !== v.status ? { status } : {}),
      });
      setDraft('');
      reload();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setError(code === 'NETWORK_ERROR' ? t('common.errorNetwork') : t('common.errorSave'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!id || !confirm(t('form.confirmDelete'))) return;
    try {
      await api.del(`/vocs/${id}`);
      flash(t('common.deleted'));
      nav('/voc');
    } catch {
      setError(t('common.errorDelete'));
    }
  }

  if (loading) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        <div className="bg-secondary h-7 w-56 animate-pulse rounded" />
        <div className="panel h-72 animate-pulse" />
      </div>
    );
  }
  if (errorCode || !v) {
    const notFound = errorCode === 'VOC_NOT_FOUND' || errorCode === 'NOT_FOUND';
    return (
      <div className="mx-auto flex max-w-3xl flex-col">
        <EmptyState
          title={notFound ? t('common.notFoundTitle') : t('common.errorLoad')}
          hint={notFound ? t('common.notFoundHint') : t('common.errorRetryHint')}
        />
      </div>
    );
  }

  const writerLine = [v.writerName, v.writerAffiliation, v.createdAt?.replace('T', ' ').slice(0, 16)]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3">
      <FormHeader title={`${t('voc.title')} · ${t('common.detail')}`} />
      <Banner tone="error">{error}</Banner>

      <FormSection
        title={v.subject}
        description={writerLine}
        action={<StatusBadge codes={VOC_STATUSES} value={v.status} styleMap={VOC_STATUS_STYLE} />}
      >
        <Row cols={2}>
          {/* 상태는 답변과 함께 바꾼다 — 사유 없는 종료를 막는다 */}
          <SelectField label={t('filter.status')} value={status} onChange={setStatus} options={VOC_STATUSES} hint={v.status !== status ? t('voc.view.statusWithReply') : undefined} />
          {/* 분류는 등록 시 정해진다 — 읽기 전용 */}
          <SelectField label={t('filter.category')} value={v.category} onChange={() => undefined} options={VOC_CATEGORIES} disabled />
        </Row>
        {v.content && (
          <div className="bg-secondary/40 mt-1 rounded-lg p-3">
            <p className="whitespace-pre-wrap text-sm">{v.content}</p>
          </div>
        )}
      </FormSection>

      <FormSection title={t('voc.view.comments')}>
        {v.comments.length === 0 ? (
          <p className="text-muted-foreground py-2 text-center text-xs">{t('voc.view.noComments')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {v.comments.map((c) => {
              // 원 등록자와 이름이 다르면(또는 상태를 바꾼 답변이면) 담당자 답변 → 오른쪽
              const mine = Boolean(c.statusChangedTo) || (c.authorName ?? '') !== (v.writerName ?? '');
              return (
                <li key={c.id} className={cn('flex flex-col gap-1', mine && 'items-end')}>
                  <span className="text-muted-foreground text-[11px]">
                    {(c.authorName ?? '—')} · {c.createdAt?.replace('T', ' ').slice(0, 16)}
                    {c.statusChangedTo && ` · ${t(VOC_STATUSES.find((s) => s.value === c.statusChangedTo)?.key ?? '')}`}
                  </span>
                  <p className={cn('max-w-[80%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm', mine ? 'bg-primary text-primary-foreground' : 'bg-secondary')}>
                    {c.body}
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-2 flex gap-2">
          <textarea
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('voc.view.commentPlaceholder')}
            className={cn(inputCls, 'h-auto resize-none py-2')}
          />
          <button
            type="button"
            onClick={() => void send()}
            disabled={!draft.trim() || busy}
            className="bg-primary text-primary-foreground inline-flex h-10 shrink-0 items-center gap-1.5 self-end rounded-lg px-4 text-sm font-semibold transition hover:opacity-90 disabled:opacity-45"
          >
            <Send className="size-4" aria-hidden />
            {t('voc.view.send')}
          </button>
        </div>
      </FormSection>

      <div className="flex justify-end gap-2 pb-6">
        <button type="button" onClick={() => nav('/voc')} className="hover:bg-secondary h-10 rounded-lg border px-4 text-sm font-medium transition">
          {t('common.close')}
        </button>
        <button
          type="button"
          onClick={() => void remove()}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-red-600/40 px-4 text-sm font-medium text-red-600 transition hover:bg-red-600/10 dark:text-red-400"
        >
          <Trash2 className="size-4" aria-hidden />
          {t('common.delete')}
        </button>
      </div>
      <span className="sr-only">{id}</span>
    </div>
  );
}
