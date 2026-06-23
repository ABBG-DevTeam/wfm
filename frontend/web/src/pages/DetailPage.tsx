import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Btn, BtnLink, EmptyState, PageHead, Panel } from '@/components/ui/primitives';

export interface DetailRow {
  label: string;
  value: ReactNode;
  /** 긴 텍스트(내용·비고)는 한 줄을 통째로 쓴다 */
  wide?: boolean;
}

/**
 * ── 읽기 전용 상세 화면 공용 틀 ───────────────────────────────────────────
 * 원본은 목록 → **상세(view)** → [수정] → 수정폼 순서로 움직인다.
 * 나는 처음에 목록에서 곧장 수정폼으로 보냈는데, 그러면 **볼 의도로 눌렀다가
 * 편집 화면에 들어가** 실수로 값을 바꿀 수 있다. 원본 동선이 안전한 쪽이다.
 *
 * 화면 6개(현장·원도급사·하수급사·기술인·공지·자료실)가 이 틀을 공유한다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export default function DetailPage({
  title,
  subtitle,
  rows,
  sections,
  editTo,
  onDelete,
  listTo,
  children,
  loading,
  errorCode,
  onRetry,
}: {
  title: string;
  subtitle?: string;
  /** 단일 섹션일 때 */
  rows?: DetailRow[];
  /** 여러 섹션일 때 (기술인처럼 정보가 많은 화면) */
  sections?: { title: string; rows: DetailRow[] }[];
  editTo?: string;
  onDelete?: () => void | Promise<void>;
  listTo: string;
  children?: ReactNode;
  /** 실데이터 로딩 중 */
  loading?: boolean;
  /** ApiError code — 있으면 에러 안내. NOT_FOUND면 "없는 항목" */
  errorCode?: string | null;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const groups = sections ?? (rows ? [{ title: t('common.detail'), rows }] : []);

  // ── 로딩 ──
  if (loading) {
    return (
      <div className="mx-auto flex min-w-0 max-w-4xl flex-col gap-3">
        <div className="bg-secondary mb-1 h-7 w-48 animate-pulse rounded" />
        {[0, 1].map((g) => (
          <div key={g} className="panel p-4">
            <div className="bg-secondary mb-3 h-4 w-24 animate-pulse rounded" />
            <div className="flex flex-col gap-2.5">
              {[0, 1, 2].map((r) => (
                <div key={r} className="bg-secondary h-3 w-full animate-pulse rounded" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // ── 에러 ──
  if (errorCode) {
    const notFound = errorCode === 'NOT_FOUND' || errorCode === 'SITE_NOT_FOUND';
    return (
      <div className="mx-auto flex min-w-0 max-w-4xl flex-col">
        <EmptyState
          title={notFound ? t('common.notFoundTitle') : t('common.errorLoad')}
          hint={notFound ? t('common.notFoundHint') : t('common.errorRetryHint')}
          action={
            notFound ? (
              <BtnLink to={listTo} variant="secondary" size="sm">
                {t('common.backToList')}
              </BtnLink>
            ) : onRetry ? (
              <Btn size="sm" onClick={onRetry}>
                {t('common.retry')}
              </Btn>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-w-0 max-w-4xl flex-col">
      <PageHead
        title={title}
        subtitle={subtitle}
        actions={
          <>
            {editTo && (
              <BtnLink to={editTo} variant="primary" icon={<Pencil className="size-3.5" aria-hidden />}>
                {t('common.edit')}
              </BtnLink>
            )}
            {onDelete && (
              <Btn
                variant="danger"
                icon={<Trash2 className="size-3.5" aria-hidden />}
                onClick={async () => {
                  if (!confirm(t('form.confirmDelete'))) return;
                  try {
                    // onDelete가 비동기(실 API)면 끝날 때까지 기다렸다 이동한다.
                    // 안 기다리면 DELETE가 날아가기 전에 목록으로 떠나 실패를 놓친다.
                    await onDelete();
                    nav(listTo);
                  } catch {
                    // 삭제 실패 — 이동하지 않고 이 화면에 남는다(핸들러가 안내를 flash했다)
                  }
                }}
              >
                {t('common.delete')}
              </Btn>
            )}
          </>
        }
      />

      <div className="flex flex-col gap-3">
        {groups.map((g) => (
          <Panel key={g.title} title={g.title} padded={false}>
            {/**
             * 정의 목록을 2열로 — 라벨은 고정폭, 값은 남은 폭.
             * 행 사이에 헤어라인을 두면 라벨과 값이 눈으로 붙는다(표와 같은 원리).
             */}
            <dl className="grid grid-cols-1 sm:grid-cols-2">
              {g.rows.map((r, i) => (
                <div
                  key={i}
                  className={cn(
                    'border-border-subtle flex min-w-0 items-start gap-3 border-b px-4 py-2.5',
                    r.wide && 'sm:col-span-2',
                  )}
                >
                  <dt className="text-muted-foreground w-28 shrink-0 text-2xs leading-5">{r.label}</dt>
                  <dd className="min-w-0 flex-1 text-xs leading-5 whitespace-pre-wrap">
                    {r.value ?? '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
        ))}

        {children}
      </div>

      <div className="mt-4 flex justify-end pb-4" data-print="hide">
        <BtnLink to={listTo} variant="secondary">
          {t('common.close')}
        </BtnLink>
      </div>
    </div>
  );
}
