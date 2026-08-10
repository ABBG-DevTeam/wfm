import { useTranslation } from 'react-i18next';
import { useMode } from '@/components/ui/primitives';
import { RISK_FILL } from '@/domain/risk-colors';
import { cn } from '@/lib/utils';

/**
 * ── 등급 순위 · 추이 (원본 F) ─────────────────────────────────────────────
 * 원본 기술인 대시보드 우측 "등급 순위":
 *   1) 소속사 기술인 중 등급 위치를 **그라디언트 띠** 위 마커로 (S-A / B+-B- / C+-D)
 *   2) 분기별 등급 **추이 타임라인**
 *
 * 등급 밴드(원본 값): S~A = 85점↑ · B+~B- = 70~84 · C+~D = 69↓.
 * 색은 위험 5단계 팔레트에서 뽑되 **등급 글자를 항상 함께** 둔다(색약 대응).
 * ─────────────────────────────────────────────────────────────────────────
 */

const BANDS = [
  { key: 'gradeBand.cd', min: 0, max: 69, risk: 'danger' as const },
  { key: 'gradeBand.b', min: 70, max: 84, risk: 'caution' as const },
  { key: 'gradeBand.sa', min: 85, max: 100, risk: 'good' as const },
] as const;

export function GradeRankBar({ score }: { score: number }) {
  const { t } = useTranslation();
  const mode = useMode();
  const pct = Math.min(100, Math.max(0, score));

  return (
    <figure className="flex flex-col gap-2">
      <div className="relative">
        {/* 그라디언트 띠 — 위험(적)→양호(녹) */}
        <div
          className="h-2.5 w-full rounded-full"
          style={{
            background: `linear-gradient(90deg, ${RISK_FILL[mode].danger} 0%, ${RISK_FILL[mode].caution} 55%, ${RISK_FILL[mode].good} 100%)`,
          }}
          role="img"
          aria-label={`${score}`}
        />
        {/* 현재 위치 마커 */}
        <div
          className="border-card absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow"
          style={{ left: `${pct}%`, backgroundColor: 'var(--foreground)' }}
        >
          <span className="sr-only">{score}</span>
        </div>
      </div>
      {/* 밴드 라벨 — 색 아래에 항상 글자 */}
      <div className="text-muted-foreground flex justify-between text-2xs">
        {BANDS.map((b) => (
          <span key={b.key} className="flex items-center gap-1">
            <span
              className="size-2 rounded-sm"
              style={{ backgroundColor: RISK_FILL[mode][b.risk] }}
              aria-hidden
            />
            {t(`dashboard.${b.key}`)}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** 분기별 등급 추이 — 타임라인. 데이터 없으면 '데이터 없음'. */
export function GradeTrend({
  quarters,
}: {
  quarters: { quarter: number; grade: string | null }[];
}) {
  const { t } = useTranslation();
  const mode = useMode();

  const gradeColor = (g: string | null): string => {
    if (!g) return 'var(--muted-foreground)';
    if (/^[SA]/.test(g)) return RISK_FILL[mode].good;
    if (/^B/.test(g)) return RISK_FILL[mode].caution;
    return RISK_FILL[mode].danger;
  };

  return (
    <ul className="flex flex-col">
      {quarters.map((q, i) => (
        <li key={q.quarter} className="flex items-center gap-3 py-1.5">
          <span className="text-muted-foreground w-12 shrink-0 text-2xs">
            {t(`quarter.${q.quarter}`)}
          </span>
          {/* 연결선 + 노드 */}
          <span className="relative flex items-center">
            <span
              className={cn(
                'grid size-6 place-items-center rounded-full text-2xs font-bold',
                q.grade ? 'text-white' : 'text-muted-foreground border',
              )}
              style={q.grade ? { backgroundColor: gradeColor(q.grade) } : undefined}
            >
              {q.grade ?? '–'}
            </span>
          </span>
          <span className="text-muted-foreground text-2xs">
            {q.grade ? '' : t('dashboard.gradeRank.noData')}
          </span>
        </li>
      ))}
    </ul>
  );
}
