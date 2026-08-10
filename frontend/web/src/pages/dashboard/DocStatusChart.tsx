import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { DOC_STATUSES } from '@/domain/codes';
import { cn } from '@/lib/utils';

/**
 * ── 하수급사 제출서류 현황 ────────────────────────────────────────────────
 * 원본은 숫자만이 아니라 **비율 그래프 + 클릭 이동**이다.
 * 대시보드 숫자를 누르면 그 상태로 필터가 걸린 기술인 목록으로 넘어간다:
 *   /admin/engineer?affilField=35&docStatusField=RED|YELLOW|GREEN
 *
 * 그래서 여기도 **누를 수 있게** 만들었다 — 조치필요 585명을 보고 바로 그 명단으로
 * 갈 수 있어야 대시보드가 일을 한다. 숫자만 보여주면 다시 메뉴로 돌아가 필터를 걸어야 한다.
 *
 * 색은 서류상태 3색을 쓰되 **막대 옆에 항상 라벨과 인원을 적는다**(색만으로 전달 금지).
 * ─────────────────────────────────────────────────────────────────────────
 */
const COLOR: Record<string, string> = {
  action: '#C63434',
  renewal: '#FFBA07',
  normal: '#57A740',
};

export function DocStatusChart({
  counts,
}: {
  /** 서류상태별 인원 — 코드값 키 */
  counts: Record<string, number>;
}) {
  const { t } = useTranslation();
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div className="flex flex-col gap-3">
      {/* 비율 막대 — 전체 중 각 상태가 차지하는 비중을 한눈에 */}
      <div
        className="flex h-3 w-full overflow-hidden rounded-full"
        role="img"
        aria-label={DOC_STATUSES.map((s) => `${t(s.key)} ${counts[s.value] ?? 0}`).join(', ')}
      >
        {DOC_STATUSES.map((s) => {
          const n = counts[s.value] ?? 0;
          if (n === 0) return null;
          return (
            <div
              key={s.value}
              // 2px 표면색 간격 — 인접 채움이 붙어 보이지 않게
              className="h-full border-r-2 border-[var(--card)] last:border-r-0"
              style={{ width: `${(n / Math.max(total, 1)) * 100}%`, backgroundColor: COLOR[s.value] }}
            />
          );
        })}
      </div>

      {/* 상태별 행 — 각 행이 필터 걸린 기술인 목록으로 가는 링크다 */}
      <ul className="flex flex-col divide-y">
        {DOC_STATUSES.map((s) => {
          const n = counts[s.value] ?? 0;
          const pct = total ? Math.round((n / total) * 100) : 0;
          return (
            <li key={s.value}>
              <Link
                to={`/engineer?docStatus=${s.value}`}
                className="hover:bg-secondary/50 -mx-2 flex items-center gap-2 rounded-md px-2 py-2 transition-colors"
              >
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: COLOR[s.value] }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-xs font-medium">{t(s.key)}</span>
                <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">{pct}%</span>
                <span
                  className={cn(
                    'shrink-0 text-sm font-bold tabular-nums',
                    s.value === 'action' && 'text-red-700 dark:text-red-400',
                    s.value === 'renewal' && 'text-amber-700 dark:text-amber-400',
                    s.value === 'normal' && 'text-emerald-700 dark:text-emerald-400',
                  )}
                >
                  {n}
                  <span className="text-muted-foreground ml-0.5 text-[10px] font-normal">
                    {t('common.unitOf.person')}
                  </span>
                </span>
                <ChevronRight className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
