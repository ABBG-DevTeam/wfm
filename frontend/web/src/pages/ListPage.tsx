import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ChevronLeft, ChevronRight, Download, Plus, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { takeFlash } from '@/store/store';
import { Btn, BtnLink, EmptyState, PageHead, Panel, SkeletonRows } from '@/components/ui/primitives';

export interface Column {
  /** i18n 키 */
  key: string;
  align?: 'left' | 'right' | 'center';
  width?: string;
}

export type Cell = string | number | ReactNode;

/**
 * ── 목록 화면 공용 틀 ─────────────────────────────────────────────────────
 * 가디언의 목록 13개가 같은 구성이다:
 *   제목 · [엑셀다운로드][등록하기] — 필터+검색 — 건수/페이지크기 — 표 — 페이지네이션
 *
 * **검색·페이지네이션·내보내기가 실제로 동작한다.** 서버 페이징이 붙기 전까지는
 * 클라이언트에서 필터·자르기를 한다 — 눌러도 아무 일이 없는 버튼을 화면에 두지 않기 위해서다.
 * API가 생기면 `applied`/`page`/`perPage`를 쿼리로 넘기고 rows만 서버 결과로 바꾸면 된다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export default function ListPage({
  title,
  columns,
  rows,
  total,
  excel,
  createLabel,
  createTo,
  rowLink,
  filters,
  loading,
  errorCode,
  onRetry,
}: {
  title: string;
  columns: Column[];
  rows: Cell[][];
  /** 서버 전체 건수(표시용). 없으면 필터 결과 수를 쓴다. */
  total?: number;
  excel?: boolean;
  createLabel?: string;
  createTo?: string;
  /** 행을 누르면 갈 경로. 주면 행 전체가 클릭·Enter 가능해진다. */
  rowLink?: (index: number) => string;
  filters?: ReactNode;
  /** 실데이터 로딩 중이면 표 골격을 보여준다 */
  loading?: boolean;
  /** ApiError code — 있으면 표 대신 에러 안내 */
  errorCode?: string | null;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [keyword, setKeyword] = useState('');
  const [applied, setApplied] = useState(''); // 검색 버튼/Enter를 눌러야 반영 (원본과 같은 방식)
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);
  // 직전 화면에서 저장했으면 한 번만 알려 준다 — "저장했는데 아무 반응 없다"를 없앤다
  const [saved] = useState(() => takeFlash());

  /** 문자열·숫자 셀만 검색 대상. 배지 같은 ReactNode 셀은 제외한다. */
  const filtered = useMemo(() => {
    const k = applied.trim().toLowerCase();
    if (!k) return rows;
    return rows.filter((row) =>
      row.some(
        (c) => (typeof c === 'string' || typeof c === 'number') && String(c).toLowerCase().includes(k),
      ),
    );
  }, [rows, applied]);

  const count = applied ? filtered.length : (total ?? filtered.length);
  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const current = Math.min(page, pages);
  const pageRows = filtered.slice((current - 1) * perPage, current * perPage);

  /** 서버 엑셀 생성 API가 붙기 전까지 CSV로 실제 내려준다. */
  function exportCsv() {
    const head = columns.map((c) => t(c.key));
    const body = filtered.map((row) =>
      row.map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : '')),
    );
    const csv = [head, ...body]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    // BOM을 붙여야 엑셀에서 한글이 깨지지 않는다
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex min-w-0 flex-col">
      <PageHead
        title={title}
        count={count}
        actions={
          <>
            {excel && (
              <Btn onClick={exportCsv} icon={<Download className="size-3.5" aria-hidden />}>
                {t('common.excelDownload')}
              </Btn>
            )}
            {createLabel && createTo && (
              <BtnLink
                to={createTo}
                variant="primary"
                icon={<Plus className="size-3.5" aria-hidden />}
              >
                {createLabel}
              </BtnLink>
            )}
          </>
        }
      />

      {saved && (
        <p
          role="status"
          className="mb-3 flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          {saved}
        </p>
      )}

      {/* 필터 + 검색 — 한 줄에 모은다. form이라 Enter로도 검색된다. */}
      <form
        data-print="hide"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(keyword);
          setPage(1);
        }}
        className="panel mb-3 flex flex-wrap items-center gap-2 p-2.5"
      >
        {filters}
        <label className="flex min-w-48 flex-1 items-center gap-2">
          <span className="text-muted-foreground shrink-0 text-2xs">{t('common.keyword')}</span>
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            className="field h-8"
          />
        </label>
        <Btn type="submit" icon={<Search className="size-3.5" aria-hidden />}>
          {t('common.search')}
        </Btn>
      </form>

      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-2xs" aria-live="polite">
          {t('common.listTotal', { total: count, page: current, pages })}
          {applied && ` · “${applied}”`}
        </p>
        <select
          value={perPage}
          onChange={(e) => {
            setPerPage(Number(e.target.value));
            setPage(1);
          }}
          aria-label={t('common.perPage', { n: perPage })}
          className="field h-7 w-auto py-0 text-2xs"
          data-print="hide"
        >
          {[10, 20, 30, 50].map((n) => (
            <option key={n} value={n}>
              {t('common.perPage', { n })}
            </option>
          ))}
        </select>
      </div>

      <Panel padded={false} className="overflow-hidden">
        <div className="overflow-x-auto">
        <table className="grid-table">
          <thead>
            <tr>
              <th className="w-11">{t('common.no')}</th>
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={{ width: col.width }}
                  className={cn(
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left',
                  )}
                >
                  {t(col.key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length + 1} className="p-0">
                  <SkeletonRows rows={8} cols={columns.length + 1} />
                </td>
              </tr>
            ) : errorCode ? (
              <tr>
                <td colSpan={columns.length + 1} className="p-0">
                  <EmptyState
                    title={
                      errorCode === 'NETWORK_ERROR'
                        ? t('common.errorNetwork')
                        : t('common.errorLoad')
                    }
                    hint={t('common.errorRetryHint')}
                    action={
                      onRetry ? (
                        <Btn size="sm" onClick={onRetry}>
                          {t('common.retry')}
                        </Btn>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className="p-0">
                  <EmptyState
                    title={t('common.noData')}
                    hint={applied ? t('common.noDataSearchHint') : t('common.noDataHint')}
                    action={
                      createLabel && createTo ? (
                        <BtnLink to={createTo} variant="primary" size="sm">
                          {createLabel}
                        </BtnLink>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            ) : (
              pageRows.map((row, i) => {
                const absolute = (current - 1) * perPage + i;
                return (
                  <tr
                    key={absolute}
                    onClick={rowLink ? () => nav(rowLink(absolute)) : undefined}
                    tabIndex={rowLink ? 0 : undefined}
                    onKeyDown={
                      rowLink
                        ? (e) => {
                            if (e.key === 'Enter') nav(rowLink(absolute));
                          }
                        : undefined
                    }
                    data-clickable={rowLink ? '' : undefined}
                    className={cn(
                      'transition-colors',
                      rowLink && 'focus:bg-accent cursor-pointer outline-none',
                    )}
                  >
                    <td className="text-muted-foreground text-2xs tabular-nums">
                      {count - absolute}
                    </td>
                    {row.map((cell, j) => (
                      <td
                        key={j}
                        className={cn(
                          columns[j]?.align === 'right'
                            ? 'text-right tabular-nums'
                            : columns[j]?.align === 'center'
                              ? 'text-center'
                              : '',
                        )}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        </div>
      </Panel>

      {/* 페이지네이션 */}
      {pages > 1 && (
        <nav
          data-print="hide"
          aria-label={t('common.pagination')}
          className="mt-3 flex items-center justify-center gap-1"
        >
          <PageBtn disabled={current === 1} onClick={() => setPage(current - 1)} label={t('common.prevPage')}>
            <ChevronLeft className="size-4" />
          </PageBtn>
          {pageNumbers(current, pages).map((n, i) =>
            n === '…' ? (
              <span key={`gap-${i}`} className="text-muted-foreground px-1 text-xs">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                onClick={() => setPage(n as number)}
                aria-current={n === current ? 'page' : undefined}
                className={cn(
                  'h-7 min-w-7 rounded-md px-2 text-2xs font-semibold tabular-nums transition',
                  n === current
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-card hover:bg-secondary border',
                )}
              >
                {n}
              </button>
            ),
          )}
          <PageBtn disabled={current === pages} onClick={() => setPage(current + 1)} label={t('common.nextPage')}>
            <ChevronRight className="size-4" />
          </PageBtn>
        </nav>
      )}
    </div>
  );
}

function PageBtn({
  disabled,
  onClick,
  label,
  children,
}: {
  disabled: boolean;
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      className="bg-card hover:bg-secondary grid size-7 place-items-center rounded-md border transition disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/** 1 … 4 5 [6] 7 8 … 112 형태로 줄인다 — 진단관리는 실제로 112페이지다. */
function pageNumbers(current: number, pages: number): (number | '…')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | '…')[] = [1];
  const from = Math.max(2, current - 1);
  const to = Math.min(pages - 1, current + 1);
  if (from > 2) out.push('…');
  for (let i = from; i <= to; i++) out.push(i);
  if (to < pages - 1) out.push('…');
  out.push(pages);
  return out;
}
