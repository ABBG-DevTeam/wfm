import { useTranslation } from 'react-i18next';
import { palette, type Mode } from '@/charts/tokens';

/**
 * 무재해 일수 진행률.
 *
 * ECharts 게이지 대신 **SVG 링 하나**로 그렸다 — 값이 하나뿐인 지표라 차트 엔진을 쓸 이유가 없고,
 * 가운데 숫자(hero figure)가 주인공이라 눈금·축이 오히려 방해된다.
 *
 * 색은 진행률 구간에 따라 상태색을 쓰되 **숫자와 라벨을 항상 함께** 보여준다 — 색만으로
 * "좋음/나쁨"을 전달하지 않는다.
 */
export function AlertGauge({
  mode,
  label,
  current,
  target,
  unit,
}: {
  mode: Mode;
  label: string;
  current: number;
  target: number;
  unit: string;
}) {
  const { t } = useTranslation();
  const p = palette(mode);
  const rate = Math.min(100, Math.round((current / target) * 100));

  // 진행률이 높을수록 좋은 지표 — 낮으면 경고
  const color = rate >= 80 ? p.status.good : rate >= 50 ? p.status.warning : p.status.critical;

  const R = 46;
  const CIRC = 2 * Math.PI * R;
  const dash = (CIRC * rate) / 100;

  return (
    <figure className="flex flex-col items-center">
      <svg viewBox="0 0 120 120" className="size-32" role="img" aria-label={`${label} ${rate}%`}>
        {/* 트랙 — 데이터가 아니라 배경이므로 격자 수준으로 물러난다 */}
        <circle cx="60" cy="60" r={R} fill="none" stroke={p.chrome.grid} strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={R}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${CIRC - dash}`}
          transform="rotate(-90 60 60)"
        />
        <text
          x="60"
          y="56"
          textAnchor="middle"
          fontSize="24"
          fontWeight="700"
          fill={p.chrome.textPrimary}
        >
          {current}
        </text>
        <text x="60" y="74" textAnchor="middle" fontSize="11" fill={p.chrome.muted}>
          / {target} {unit}
        </text>
      </svg>

      <figcaption className="mt-1 text-center">
        <p className="text-xs font-semibold">{label}</p>
        <p className="text-muted-foreground text-[11px]">
          {t('common.achievement')} {rate}% · {t('dashboard.risk.daysLeft', { n: target - current })}
        </p>
      </figcaption>
    </figure>
  );
}
