import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { RISK_LEVELS, type RiskLevel } from '@/domain/codes';
import { docBadgeStyle, riskBadgeStyle, riskStep, type Mode } from '@/domain/risk-colors';

/**
 * ══════════════════════════════════════════════════════════════════════════
 *  공용 프리미티브
 * ══════════════════════════════════════════════════════════════════════════
 * 화면 50개가 같은 조각을 쓴다. 화면마다 스타일을 직접 쓰면 밀도·여백·색이
 * 조금씩 어긋나고, 그게 "기본 템플릿처럼 보이는" 가장 큰 원인이다.
 * 여기 있는 것만 쓰고, 여기 없는 게 필요하면 **여기에 추가**한다.
 * ══════════════════════════════════════════════════════════════════════════
 */

/** 현재 테마 — 상태색이 모드별로 다르므로 컴포넌트가 알아야 한다. */
export function useMode(): Mode {
  const [mode, setMode] = useState<Mode>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );
  useEffect(() => {
    const el = document.documentElement;
    const obs = new MutationObserver(() =>
      setMode(el.classList.contains('dark') ? 'dark' : 'light'),
    );
    obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return mode;
}

// ── 페이지 머리 ────────────────────────────────────────────────────────────

/**
 * 페이지 제목 줄. 제목 왼쪽 정렬 + 액션 오른쪽.
 * `count`는 목록 건수 — 제목 옆에 두면 "지금 몇 건을 보고 있나"를 항상 알 수 있다.
 */
export function PageHead({
  title,
  subtitle,
  count,
  actions,
}: {
  title: string;
  subtitle?: string;
  count?: number;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="flex items-baseline gap-2 text-xl font-bold tracking-tight">
          <span className="truncate">{title}</span>
          {count !== undefined && (
            <span className="text-muted-foreground text-sm font-medium tabular-nums">
              {count.toLocaleString()}
            </span>
          )}
        </h1>
        {subtitle && <p className="text-muted-foreground mt-0.5 text-xs">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

// ── 담기 ──────────────────────────────────────────────────────────────────

export function Panel({
  title,
  subtitle,
  action,
  padded = true,
  className,
  children,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  /** 표를 담을 때는 false — 표가 패널 가장자리까지 닿아야 한다 */
  padded?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn('panel flex min-w-0 flex-col', className)}>
      {(title || action) && (
        <div className="panel-head">
          <div className="flex min-w-0 items-center gap-2">
            {/* 강조 막대 — 폼 섹션(FormSection)과 같은 규격. 상세·폼이 형제로 보이게. */}
            {title && <span className="bg-primary/70 h-3.5 w-1 shrink-0 rounded-full" aria-hidden />}
            <div className="min-w-0">
              {title && <h2 className="panel-title truncate">{title}</h2>}
              {subtitle && (
                <p className="text-muted-foreground mt-0.5 truncate text-2xs">{subtitle}</p>
              )}
            </div>
          </div>
          {action && <div className="flex shrink-0 items-center gap-1">{action}</div>}
        </div>
      )}
      <div className={cn('min-w-0 flex-1', padded && 'p-4')}>{children}</div>
    </section>
  );
}

// ── 버튼 ──────────────────────────────────────────────────────────────────

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary-hover',
  secondary: 'bg-card border border-border text-foreground hover:bg-secondary',
  ghost: 'text-muted-foreground hover:text-foreground hover:bg-secondary',
  danger:
    'border border-destructive/40 text-destructive hover:bg-destructive/10',
};

export function Btn({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'sm' | 'md';
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-medium transition-colors',
        'disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' ? 'h-7 px-2 text-2xs' : 'h-[var(--control-h)] px-3 text-xs',
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

/** 버튼과 시각적으로 동일한 링크 — 등록/수정 같은 이동에 쓴다. */
export function BtnLink({
  to,
  variant = 'primary',
  size = 'md',
  icon,
  className,
  children,
}: {
  to: string;
  variant?: Variant;
  size?: 'sm' | 'md';
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-medium transition-colors',
        size === 'sm' ? 'h-7 px-2 text-2xs' : 'h-[var(--control-h)] px-3 text-xs',
        VARIANT[variant],
        className,
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

// ── 지표 ──────────────────────────────────────────────────────────────────

/**
 * 지표 타일 — 숫자 하나가 주인공인 자리.
 *
 * 차트로 만들면 안 되는 값들이 있다: "무재해 284일", "장비 28대".
 * 한 숫자를 막대 하나로 그리는 건 잉크 낭비다.
 */
export function StatTile({
  label,
  value,
  unit,
  hint,
  tone = 'default',
  to,
}: {
  label: string;
  value: number | string;
  unit?: string;
  hint?: string;
  /** 상태 톤 — 색만으로 전달하지 않으므로 hint에 이유를 적는다 */
  tone?: 'default' | 'good' | 'warn' | 'bad';
  to?: string;
}) {
  const mode = useMode();
  const toneInk: Record<string, string | undefined> = {
    default: undefined,
    good: riskBadgeStyle('good', mode).color,
    warn: riskBadgeStyle('caution', mode).color,
    bad: riskBadgeStyle('danger', mode).color,
  };

  const body = (
    <>
      <p className="text-muted-foreground truncate text-2xs font-medium">{label}</p>
      <p className="mt-1 flex items-baseline gap-1">
        <span
          className="text-stat font-bold leading-none tracking-tight tabular-nums"
          style={{ color: toneInk[tone] }}
        >
          {typeof value === 'number' ? value.toLocaleString() : value}
        </span>
        {unit && <span className="text-muted-foreground text-xs font-medium">{unit}</span>}
      </p>
      {hint && <p className="text-muted-foreground mt-1 truncate text-2xs">{hint}</p>}
    </>
  );

  if (to) {
    return (
      <Link to={to} className="panel hover:border-primary/50 block p-3.5 transition-colors">
        {body}
      </Link>
    );
  }
  return <div className="panel p-3.5">{body}</div>;
}

// ── 상태 배지 ──────────────────────────────────────────────────────────────

/**
 * 위험 5단계 배지.
 *
 * **단계 번호가 색보다 먼저다.** 녹→적 램프는 적록색약이 인접 단계를 구분할 수
 * 없어서(근거: domain/risk-colors.ts) 색은 보조 신호로만 쓴다.
 * 그래서 항상 `3·경계` 처럼 번호와 이름이 함께 나온다.
 */
export function RiskBadge({ level, showStep = true }: { level: RiskLevel; showStep?: boolean }) {
  const { t } = useTranslation();
  const mode = useMode();
  const code = RISK_LEVELS.find((r) => r.value === level);
  const style = riskBadgeStyle(level, mode);

  return (
    <span
      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-2xs font-semibold whitespace-nowrap"
      style={style}
    >
      {showStep && <span className="tabular-nums opacity-70">{riskStep(level)}</span>}
      {t(code?.key ?? '')}
    </span>
  );
}

/** 서류 상태 배지 (🔴🟡🟢) — 3단계라 색으로도 구분되지만 라벨은 항상 붙인다. */
export function DocBadge({ status, label }: { status: string; label: string }) {
  const mode = useMode();
  return (
    <span
      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-2xs font-semibold whitespace-nowrap"
      style={docBadgeStyle(status, mode)}
    >
      <span
        className="size-1.5 shrink-0 rounded-full"
        style={{ background: 'currentColor' }}
        aria-hidden
      />
      {label}
    </span>
  );
}

/** 일반 배지 — 승인 상태·VOC 상태처럼 도메인 색이 정해지지 않은 값. */
export function Tag({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'info' | 'good' | 'warn' | 'bad';
}) {
  const TONE: Record<string, string> = {
    neutral: 'bg-secondary text-secondary-foreground border-border',
    info: 'bg-primary-soft text-accent-foreground border-primary/25',
    good: 'bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400',
    warn: 'bg-amber-500/12 text-amber-700 border-amber-500/25 dark:text-amber-400',
    bad: 'bg-red-500/12 text-red-700 border-red-500/25 dark:text-red-400',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-1.5 py-0.5 text-2xs font-semibold whitespace-nowrap',
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

// ── 빈 상태 ────────────────────────────────────────────────────────────────

/**
 * 빈 목록. "데이터 없음"만 띄우면 사용자는 다음에 뭘 할지 모른다 —
 * **다음 행동**을 같이 준다.
 */
export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <p className="text-sm font-semibold">{title}</p>
      {hint && <p className="text-muted-foreground max-w-sm text-xs">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** 로딩 자리 — 표 골격을 그려 레이아웃이 튀지 않게 한다. */
export function SkeletonRows({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-border-subtle divide-y">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-3 px-3" style={{ height: 'var(--row-h)' }}>
          {Array.from({ length: cols }).map((_, c) => (
            <div
              key={c}
              className="bg-secondary h-3 animate-pulse rounded"
              style={{ width: `${[28, 18, 22, 14, 18][c % 5]}%` }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

// ── 비율 막대 ──────────────────────────────────────────────────────────────

/**
 * 목표 대비 달성률. 게이지 차트를 쓸 자리가 아니다 —
 * 값 하나에 원형 게이지를 쓰면 공간만 먹고 읽기는 더 어렵다.
 *
 * 100%를 넘으면 넘친 만큼을 다른 채움으로 표시한다(깎아서 감추지 않는다).
 */
export function ProgressBar({
  value,
  max,
  label,
  unit,
}: {
  value: number;
  max: number;
  label?: string;
  unit?: string;
}) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  const over = pct > 100;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        {label && <span className="text-muted-foreground truncate text-2xs">{label}</span>}
        <span className="text-xs font-semibold tabular-nums">
          {value.toLocaleString()}
          {unit}
          <span className="text-muted-foreground font-normal">
            {' / '}
            {max.toLocaleString()}
            {unit}
          </span>
        </span>
      </div>
      <div
        className="bg-sunken h-1.5 w-full overflow-hidden rounded-full"
        role="img"
        aria-label={`${Math.round(pct)}%`}
      >
        <div
          className={cn('h-full rounded-full', over ? 'bg-amber-500' : 'bg-primary')}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
    </div>
  );
}
