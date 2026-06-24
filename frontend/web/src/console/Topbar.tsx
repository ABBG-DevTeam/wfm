import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  CalendarRange,
  CloudSun,
  Factory,
  HardHat,
  Layers,
  LogOut,
  Megaphone,
  Menu,
} from 'lucide-react';

import { useNavigate } from 'react-router-dom';

import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/theme-toggle';
import { useScope } from './scope';
import { useMoelNotices, useWeather } from './external';
import { useAuth } from './auth';

/**
 * ── 상단 바 ───────────────────────────────────────────────────────────────
 * 원본 가디언 상단을 콘솔 밀도로 옮겼다. 원본은 카드 7장(날씨·속보·현장·날짜·
 * 발주처·원도급사·슬로건)이 큰 그리드를 차지하는데, 사이드바 콘솔에 그대로 넣으면
 * 본문이 눌린다. **정보는 같게, 밀도만 콘솔에 맞게** 재구성했다:
 *
 *  1행 **범위** — 현장(고름) · 라인 · 분기 + 발주처·원도급사(현장에 따라오는 읽기 정보)
 *     + 날씨 칩 + 언어/테마/로그아웃
 *  2행 **속보** — 고용노동부 RSS 티커(날짜 포함) + 현장 안전 슬로건
 *
 * ⚠️ 고르는 건 현장·라인·분기 **3개뿐**이다(원본 확인). 발주처는 앞서 셀렉트였는데
 * 원본에 없어서 읽기 정보로 내렸다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export default function Topbar({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { scope, setScope, options, meta, loadingSites } = useScope();
  const { user, logout } = useAuth();
  const weather = useWeather();

  return (
    <header
      data-print="hide"
      className="bg-card/95 border-border sticky top-0 z-30 border-b backdrop-blur"
    >
      {/* 1행 — 범위 */}
      <div className="console-toolbar flex min-h-14 items-center gap-3 px-3 py-2 md:px-5">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label={t('nav.openMenu')}
          className="hover:bg-secondary grid size-9 shrink-0 place-items-center rounded-md transition md:hidden"
        >
          <Menu className="size-4" />
        </button>

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5">
          <Picker
            Icon={Factory}
            label={t('context.site')}
            value={scope.site}
            options={
              loadingSites
                ? [{ value: '', label: t('common.loading') }]
                : options.sites.length
                  ? options.sites
                  : [{ value: '', label: t('context.noSites') }]
            }
            onChange={(v) => setScope({ ...scope, site: v, line: 'all' })}
            wide
          />
          <Picker
            Icon={Layers}
            label={t('context.line')}
            value={scope.line}
            options={options.lines}
            onChange={(v) => setScope({ ...scope, line: v })}
          />
          <Picker
            Icon={CalendarRange}
            label={t('context.quarter')}
            value={scope.quarter}
            options={options.quarters}
            onChange={(v) => setScope({ ...scope, quarter: v })}
          />

          {/* 발주처·원도급사 — 현장에 따라오는 읽기 정보(고르는 값 아님) */}
          <span className="text-muted-foreground hidden items-center gap-3 text-2xs xl:flex">
            <span className="flex items-center gap-1">
              <Building2 className="size-3.5" aria-hidden />
              {t('context.orderer')}
              <b className="text-foreground font-semibold">{meta.orderer}</b>
            </span>
            <span className="flex items-center gap-1">
              <HardHat className="size-3.5" aria-hidden />
              {t('context.primeContractor')}
              <b className="text-foreground font-semibold">{meta.primeContractor}</b>
            </span>
          </span>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <WeatherChip
            station={weather.stationName}
            temp={weather.ta}
            feels={weather.feelsLike}
          />
          {/* 로그인 계정 — 이메일 앞부분을 보여준다 */}
          {user && (
            <span className="text-muted-foreground hidden max-w-32 truncate text-2xs md:inline">
              {user.email}
            </span>
          )}
          <ThemeToggle />
          <button
            type="button"
            aria-label={t('common.logout')}
            title={t('common.logout')}
            onClick={() => {
              logout();
              nav('/login', { replace: true });
            }}
            className="text-muted-foreground hover:text-foreground hover:bg-secondary grid size-9 place-items-center rounded-md transition"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>

      {/* 2행 — 고용노동부 속보 티커 + 슬로건 */}
      <NewsStrip slogan={meta.slogan} />
      <p className="text-muted-foreground px-3 pb-2 text-xs md:px-5">Line and quarter filter assessment scores. Operational cards show their own reporting periods.</p>
    </header>
  );
}

/** 날씨 칩 — 원본 날씨 카드를 콘솔 밀도로 압축. 기온 + 체감 + 관측소. */
function WeatherChip({ station, temp, feels }: { station: string; temp: number; feels: number }) {
  const { t } = useTranslation();
  return (
    <span
      className="bg-sunken text-muted-foreground hidden items-center gap-1.5 rounded-md px-2 py-1 text-2xs md:flex"
      title={t('context.weatherFeels', { feels })}
    >
      <CloudSun className="size-3.5 text-amber-500" aria-hidden />
      <b className="text-foreground font-semibold tabular-nums">{temp.toFixed(1)}°</b>
      <span className="hidden lg:inline">{station}</span>
    </span>
  );
}

/**
 * 속보 티커 — 고용노동부 RSS. 원본이 최신 공지를 상단에 계속 흘린다.
 * 여러 건을 5초 간격으로 돌린다(마퀴는 읽기 어렵다).
 */
function NewsStrip({ slogan }: { slogan: string }) {
  const { t } = useTranslation();
  const notices = useMoelNotices();
  const [i, setI] = useState(0);

  useEffect(() => {
    if (notices.length < 2) return;
    const id = setInterval(() => setI((n) => (n + 1) % notices.length), 5000);
    return () => clearInterval(id);
  }, [notices.length]);

  const cur = notices[i];
  if (!cur) return null;

  return (
    <div className="border-border-subtle bg-sunken/60 hidden items-center gap-3 border-t px-5 py-1.5 lg:flex">
      <span className="text-primary flex shrink-0 items-center gap-1.5 text-2xs font-semibold">
        <Megaphone className="size-3.5" aria-hidden />
        {t('context.breakingNews')}
      </span>
      <a
        href={cur.link}
        target="_blank"
        rel="noreferrer"
        className="text-muted-foreground hover:text-foreground min-w-0 flex-1 truncate text-2xs transition-colors"
      >
        {cur.title}
        <span className="text-muted-foreground/60 ml-2 tabular-nums">{cur.date.slice(0, 10)}</span>
      </a>
      {slogan && (
        <p className="text-muted-foreground/80 hidden shrink-0 truncate text-2xs italic xl:block">
          {`“${slogan}”`}
        </p>
      )}
    </div>
  );
}

function Picker({
  Icon,
  label,
  value,
  options,
  onChange,
  wide,
}: {
  Icon: typeof Building2;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  wide?: boolean;
}) {
  return (
    <label className="flex min-w-0 items-center gap-1.5">
      <Icon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
      <span className="text-muted-foreground hidden text-2xs whitespace-nowrap xl:inline">
        {label}
      </span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn('field h-8 min-w-0 py-0 text-xs font-medium', wide ? 'max-w-56' : 'max-w-36')}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
