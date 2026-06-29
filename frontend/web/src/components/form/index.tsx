import { useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Paperclip, Search, X } from 'lucide-react';
import { EMAIL_DOMAINS, type Code } from '@/domain/codes';
import { cn } from '@/lib/utils';

/**
 * ── 공용 폼 조각 ──────────────────────────────────────────────────────────
 * 가디언의 등록·수정 화면 10여 개가 같은 입력 유형을 반복한다:
 *   텍스트 · 셀렉트 · 날짜 · 파일 · 우편번호주소 · 분리형 이메일
 *
 * 화면마다 새로 짜면 라벨/필수표시/에러 연결이 제각각이 되므로 여기서 고정한다.
 * 라벨은 **i18n 키가 아니라 완성된 문자열**을 받는다 — 호출부에서 t()를 부르는 편이
 * 키 네임스페이스가 화면마다 달라 더 자연스럽다.
 * ─────────────────────────────────────────────────────────────────────────
 */

/**
 * 모든 입력이 쓰는 클래스. `.field`(index.css)가 높이·배경·포커스를 정하고
 * 여기서는 오류 상태만 얹는다 — 규격이 두 곳에 있으면 반드시 어긋난다.
 */
export const inputCls = 'field aria-[invalid=true]:border-destructive';

/** 폼 섹션 — 가디언의 "기본정보" 같은 묶음 */
export function FormSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <header className="panel-head">
        <div className="flex min-w-0 items-center gap-2">
          {/* 섹션 앞 강조 막대 — 폼이 길 때 섹션 경계가 눈에 들어온다 */}
          <span className="bg-primary/70 h-3.5 w-1 shrink-0 rounded-full" aria-hidden />
          <div className="min-w-0">
            <h2 className="panel-title">{title}</h2>
            {description && (
              <p className="text-muted-foreground mt-0.5 text-2xs leading-relaxed">{description}</p>
            )}
          </div>
        </div>
        {action}
      </header>
      {/* 세로 리듬 gap-y-4 — 이전 gap-3은 너무 붙었고 섹션 자체 여백과 겹쳐 성겨 보였다 */}
      <div className="flex flex-col gap-y-4 p-4">{children}</div>
    </section>
  );
}

/**
 * 한 줄에 여러 필드.
 * gap을 x/y로 나눈다 — 좁은 화면에서 세로로 접힐 때 세로 간격(gap-y-3.5)이
 * 가로 간격(gap-x-4)과 달라야 리듬이 산다.
 */
export function Row({ cols = 3, children }: { cols?: 1 | 2 | 3 | 4; children: ReactNode }) {
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-x-4 gap-y-3.5',
        cols === 2 && 'sm:grid-cols-2',
        cols === 3 && 'sm:grid-cols-3',
        cols === 4 && 'sm:grid-cols-4',
      )}
    >
      {children}
    </div>
  );
}

export function Field({
  label,
  required,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: (props: { id: string; invalid: boolean; describedBy?: string }) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-h` : undefined;
  const errId = error ? `${id}-e` : undefined;
  return (
    <div className={cn('flex min-w-0 flex-col', className)}>
      {/**
       * 라벨은 **작고 muted**하게. 이전엔 text-xs 볼드 검정이라 입력값보다 라벨이
       * 더 튀어서 폼이 "라벨 목록"처럼 보였다. 값이 주인공, 라벨은 안내.
       */}
      <label htmlFor={id} className="text-muted-foreground mb-1 flex items-center gap-0.5 text-2xs font-medium">
        {label}
        {required && (
          <span className="text-destructive" aria-hidden>
            *
          </span>
        )}
      </label>
      {children({ id, invalid: Boolean(error), describedBy: [errId, hintId].filter(Boolean).join(' ') || undefined })}
      {error ? (
        <p id={errId} role="alert" className="text-destructive mt-1 text-2xs">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="text-muted-foreground mt-1 text-2xs leading-snug">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  required,
  hint,
  error,
  type = 'text',
  maxLength,
  placeholder,
  disabled,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  hint?: string;
  error?: string;
  type?: string;
  maxLength?: number;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Field label={label} required={required} hint={hint} error={error} className={className}>
      {({ id, invalid, describedBy }) => (
        <input
          id={id}
          type={type}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          className={inputCls}
        />
      )}
    </Field>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  required,
  hint,
  error,
  disabled,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Code[] 또는 {value,label}[] 둘 다 받는다 */
  options: (Code | { value: string; label: string })[];
  required?: boolean;
  hint?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label} required={required} hint={hint} error={error} className={className}>
      {({ id, invalid, describedBy }) => (
        <select
          id={id}
          value={value}
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          className={inputCls}
        >
          <option value="">{t('common.select')}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {'key' in o ? t(o.key) : o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  rows = 4,
  required,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  required?: boolean;
  hint?: string;
}) {
  return (
    <Field label={label} required={required} hint={hint}>
      {({ id }) => (
        <textarea
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(inputCls, 'h-auto resize-y py-2')}
        />
      )}
    </Field>
  );
}

/**
 * 우편번호 + 주소 + 상세주소.
 * 가디언은 `zipcode / addr1 / addr2` 세 필드를 쓰고 우편번호 검색 팝업으로 앞 두 개를 채운다.
 * ⚠️ 실제 주소검색(다음/카카오 우편번호 API) 연동은 키가 필요해 미연결 — 버튼만 자리를 잡아 뒀다.
 */
export function AddressField({
  label,
  zipcode,
  addr1,
  addr2,
  onChange,
  required,
}: {
  label: string;
  zipcode: string;
  addr1: string;
  addr2: string;
  onChange: (v: { zipcode: string; addr1: string; addr2: string }) => void;
  required?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label} required={required}>
      {({ id }) => (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input
              id={id}
              value={zipcode}
              readOnly
              placeholder="00000"
              className={cn(inputCls, 'w-28 shrink-0')}
            />
            <button
              type="button"
              onClick={() => onChange({ zipcode: '13529', addr1: '경기도 성남시 분당구 판교역로', addr2 })}
              className="bg-card hover:bg-secondary border-border inline-flex h-[var(--control-h)] shrink-0 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition"
            >
              <Search className="size-3.5" aria-hidden />
              {t('form.addressSearch')}
            </button>
          </div>
          <input value={addr1} readOnly className={inputCls} />
          <input
            value={addr2}
            placeholder={t('form.detailAddress')}
            onChange={(e) => onChange({ zipcode, addr1, addr2: e.target.value })}
            className={inputCls}
          />
        </div>
      )}
    </Field>
  );
}

/**
 * 분리형 이메일 — 가디언의 `email1 + email_type` 구조.
 * 도메인을 고르면 뒷부분이 잠기고, "직접입력"이면 열린다.
 */
export function EmailField({
  label,
  local,
  domain,
  onChange,
}: {
  label: string;
  local: string;
  domain: string;
  onChange: (v: { local: string; domain: string }) => void;
}) {
  const { t } = useTranslation();
  const preset = EMAIL_DOMAINS.includes(domain as never) && domain !== 'direct';
  return (
    <Field label={label}>
      {({ id }) => (
        <div className="flex items-center gap-1.5">
          <input
            id={id}
            value={local}
            onChange={(e) => onChange({ local: e.target.value, domain })}
            className={inputCls}
          />
          <span className="text-muted-foreground shrink-0 text-sm">@</span>
          <input
            value={preset ? domain : domain === 'direct' ? '' : domain}
            readOnly={preset}
            onChange={(e) => onChange({ local, domain: e.target.value })}
            className={cn(inputCls, 'w-40 shrink-0', preset && 'bg-secondary/60')}
          />
          <select
            value={preset ? domain : 'direct'}
            aria-label={label}
            onChange={(e) => onChange({ local, domain: e.target.value })}
            className={cn(inputCls, 'w-32 shrink-0')}
          >
            <option value="direct">{t('form.emailDirect')}</option>
            {EMAIL_DOMAINS.filter((d) => d !== 'direct').map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      )}
    </Field>
  );
}

/** 파일 첨부 — 사업자등록증·프로필사진 등 */
export function FileField({
  label,
  value,
  onChange,
  accept,
  hint,
}: {
  label: string;
  value: File | null;
  onChange: (f: File | null) => void;
  accept?: string;
  hint?: string;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Field label={label} hint={hint}>
      {({ id }) => (
        <div className="flex items-center gap-2">
          <input
            id={id}
            ref={ref}
            type="file"
            accept={accept}
            onChange={(e) => onChange(e.target.files?.[0] ?? null)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => ref.current?.click()}
            className="hover:bg-secondary inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition"
          >
            <Paperclip className="size-3.5" aria-hidden />
            {t('form.fileSelect')}
          </button>
          {value && (
            <span className="text-muted-foreground flex min-w-0 items-center gap-1 text-xs">
              <span className="truncate">{value.name}</span>
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  if (ref.current) ref.current.value = '';
                }}
                aria-label={t('form.removeFile')}
                className="hover:text-foreground shrink-0"
              >
                <X className="size-3.5" />
              </button>
            </span>
          )}
        </div>
      )}
    </Field>
  );
}

/** 폼 하단 저장/취소 바 */
export function FormActions({
  onCancel,
  onSave,
  saving,
  saveLabel,
}: {
  onCancel: () => void;
  onSave: () => void;
  saving?: boolean;
  saveLabel?: string;
}) {
  const { t } = useTranslation();
  return (
    /**
     * **하단 고정 액션 바.** 폼이 길면(기술인 등록은 4섹션) 저장 버튼이 스크롤 밖으로
     * 나가 매번 끝까지 내려야 했다. sticky로 항상 손닿는 곳에 둔다.
     */
    <div
      data-print="hide"
      className="bg-background/85 border-border-subtle sticky bottom-0 z-10 -mx-3 mt-1 flex justify-end gap-2 border-t px-3 py-3 backdrop-blur md:-mx-5 md:px-5"
    >
      <button
        type="button"
        onClick={onCancel}
        className="bg-card hover:bg-secondary border-border h-[var(--control-h)] rounded-md border px-4 text-xs font-medium transition"
      >
        {t('common.cancel')}
      </button>
      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        className="bg-primary text-primary-foreground hover:bg-primary-hover h-[var(--control-h)] rounded-md px-5 text-xs font-semibold transition disabled:opacity-45"
      >
        {saveLabel ?? t('common.save')}
      </button>
    </div>
  );
}

/** 폼 화면 제목 — 목록·상세의 PageHead와 같은 크기(text-xl)로 통일 */
export function FormHeader({
  title,
  description,
  badge,
}: {
  title: string;
  description?: string;
  /** 제목 옆 상태 배지 (예: 평가표의 가점/감점 구분) */
  badge?: ReactNode;
}) {
  return (
    <header className="mb-4">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {badge}
      </div>
      {description && <p className="text-muted-foreground mt-0.5 text-xs">{description}</p>}
    </header>
  );
}

/** 저장 성공/실패 알림을 화면 상단에 띄우는 간단한 배너 */
export function Banner({ tone, children }: { tone: 'error' | 'info'; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  if (!open || !children) return null;
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-lg border px-3 py-2 text-sm',
        tone === 'error'
          ? 'border-destructive/30 bg-destructive/10 text-destructive'
          : 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400',
      )}
    >
      <span className="flex-1">{children}</span>
      <button type="button" onClick={() => setOpen(false)} aria-label="close">
        <X className="size-4" />
      </button>
    </p>
  );
}
