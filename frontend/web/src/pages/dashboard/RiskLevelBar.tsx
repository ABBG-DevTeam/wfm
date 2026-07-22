import { useTranslation } from 'react-i18next';
import { RISK_LEVELS, toRiskLevel } from '@/domain/codes';
import { RISK_FILL, riskStep } from '@/domain/risk-colors';
import { useMode, RiskBadge } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

/**
 * ── 현장 위험 등급 5단계 ──────────────────────────────────────────────────
 * 원본 `chart5`에 대응. 5구간을 늘어놓고 현재 위치를 표시한다.
 *
 * **색은 보조 신호다.** 검증에서 원본 램프(녹→황→주→적)가 적록색약에게
 * 인접 단계 구분이 불가능하다는 게 확인됐다(근거: domain/risk-colors.ts).
 * 그래서 순서를 전달하는 주 채널을 셋으로 늘렸다:
 *   1) **단계 번호** 1~5 — 색을 못 봐도 순서가 읽힌다
 *   2) **위치** — 왼쪽이 낮고 오른쪽이 높다
 *   3) **현재 구간만 채움** — 나머지는 흐리게, 채움 여부가 형태 차이를 만든다
 * 색은 네 번째다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export function RiskLevelBar({ score }: { score: number }) {
  const { t } = useTranslation();
  const mode = useMode();
  const current = toRiskLevel(score);

  return (
    <figure className="flex flex-col gap-2.5">
      <div className="flex items-end justify-between gap-2">
        <figcaption className="text-2xs text-muted-foreground font-medium">
          {t('dashboard.riskGauge')}
        </figcaption>
        <div className="flex items-baseline gap-1.5">
          <span className="text-lg font-bold leading-none tabular-nums">{score}</span>
          <RiskBadge level={current.value} />
        </div>
      </div>

      <div
        className="flex gap-1"
        role="img"
        aria-label={`${t(current.key)} (${riskStep(current.value)}/5) · ${score}`}
      >
        {RISK_LEVELS.map((lv) => {
          const active = lv.value === current.value;
          return (
            <div key={lv.value} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <div
                className={cn(
                  'h-2 w-full rounded-full transition-opacity',
                  // 2px 표면색 간격이 인접 채움을 붙어 보이지 않게 한다
                  active ? 'ring-card ring-2' : 'opacity-20',
                )}
                style={{ backgroundColor: RISK_FILL[mode][lv.value] }}
              />
              <span
                className={cn(
                  'flex items-center gap-0.5 text-[10px] leading-none whitespace-nowrap',
                  active ? 'text-foreground font-bold' : 'text-muted-foreground',
                )}
              >
                <span className="tabular-nums opacity-60">{riskStep(lv.value)}</span>
                <span className="hidden sm:inline">{t(lv.key)}</span>
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
