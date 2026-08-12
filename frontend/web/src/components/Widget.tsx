import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Table2, LineChart as LineChartIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * 대시보드 위젯 카드.
 *
 * `table`을 주면 **"표로 보기" 토글**이 생긴다. 장식이 아니라 접근성 요건이다 —
 * 검증에서 light 모드 aqua 계열이 대비 3:1에 못 미쳐(2.74:1) 텍스트 대안이 필요하고,
 * 색을 구분하기 어려운 사용자·인쇄·스크린리더에도 이 표가 유일한 경로다.
 */
export default function Widget({
  title,
  subtitle,
  action,
  table,
  className,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  /** 차트와 같은 데이터를 담은 표 (접근성 대안) */
  table?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [showTable, setShowTable] = useState(false);

  return (
    <section className={cn('panel flex min-w-0 flex-col', className)}>
      <header className="panel-head">
        <div className="min-w-0">
          <h2 className="panel-title truncate">{title}</h2>
          {subtitle && (
            <p className="text-muted-foreground mt-0.5 truncate text-2xs">{subtitle}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {action}
          {table && (
            <button
              type="button"
              onClick={() => setShowTable((s) => !s)}
              aria-pressed={showTable}
              title={showTable ? t('dashboard.chart.chart') : t('dashboard.chart.table')}
              className="text-muted-foreground hover:text-foreground hover:bg-secondary grid size-6 place-items-center rounded transition"
            >
              {showTable ? <LineChartIcon className="size-3.5" /> : <Table2 className="size-3.5" />}
              <span className="sr-only">
                {showTable ? t('dashboard.chart.chart') : t('dashboard.chart.table')}
              </span>
            </button>
          )}
        </div>
      </header>
      <div className="min-w-0 flex-1 p-4">{showTable && table ? table : children}</div>
    </section>
  );
}

/** 위젯 안의 작은 데이터 표 — 차트의 텍스트 대안. */
export function DataTable({
  head,
  rows,
}: {
  head: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full text-2xs">
        <thead>
          <tr className="text-muted-foreground border-border border-b">
            {/* 헤더 텍스트는 비거나 중복될 수 있어(예: ['','']) 인덱스로 키를 준다 */}
            {head.map((h, i) => (
              <th key={i} className="px-2 py-1.5 text-left font-semibold whitespace-nowrap first:pl-1">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-border-subtle border-b last:border-0">
              {row.map((cell, j) => (
                <td
                  key={j}
                  className={cn(
                    'px-2 py-1.5 first:pl-1',
                    // 숫자 열은 자릿수를 맞춘다 — 세로로 비교하는 값이라
                    typeof cell === 'number' ? 'text-right tabular-nums' : '',
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** KPI 한 칸 (목표/현재/달성률처럼 숫자 하나가 주인공일 때) */
export function Stat({
  label,
  value,
  unit,
  tone,
}: {
  label: string;
  value: string | number;
  unit?: string;
  tone?: 'default' | 'good' | 'warning' | 'critical';
}) {
  return (
    <div className="min-w-0">
      <p className="text-muted-foreground truncate text-2xs font-medium">{label}</p>
      <p
        className={cn(
          'mt-0.5 text-lg font-bold leading-tight tabular-nums',
          tone === 'good' && 'text-emerald-600 dark:text-emerald-400',
          tone === 'warning' && 'text-amber-600 dark:text-amber-400',
          tone === 'critical' && 'text-red-600 dark:text-red-400',
        )}
      >
        {value}
        {unit && <span className="text-muted-foreground ml-0.5 text-2xs font-normal">{unit}</span>}
      </p>
    </div>
  );
}
