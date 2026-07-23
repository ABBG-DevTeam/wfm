import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { LogOut, ShieldAlert, UserCheck, Users } from 'lucide-react';

import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/theme-toggle';

/**
 * ── 운영 관리자 콘솔 셸 ───────────────────────────────────────────────────
 * 사용자 콘솔(web)과 **의도적으로 다르게** 생겼다.
 *
 * 이 화면은 계정을 정지시키고 가입을 반려하는 곳이다. 사용자 콘솔과 비슷하게 생기면
 * 탭 두 개를 띄워 놓고 작업하다 엉뚱한 창에서 되돌리기 어려운 조작을 하게 된다.
 * 그래서 사이드바 + 붉은 계열 상단 띠로 "여기는 운영자 화면"임을 계속 상기시킨다.
 *
 * 메뉴가 둘뿐이라 GNB가 아니라 사이드바를 썼다 — 앞으로 늘어날 자리이기도 하다.
 * ─────────────────────────────────────────────────────────────────────────
 */
const NAV = [
  { to: '/signup-requests', label: '가입 승인', Icon: UserCheck },
  { to: '/accounts', label: '계정 관리', Icon: Users },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="bg-background min-h-screen">
      {/* 운영자 화면임을 알리는 띠 — 사용자 콘솔과 헷갈리지 않게 */}
      <div className="flex h-7 items-center justify-center gap-1.5 bg-red-600 text-[11px] font-semibold text-white">
        <ShieldAlert className="size-3.5" aria-hidden />
        운영 관리자 — 계정 정지·가입 반려 등 되돌리기 어려운 작업이 포함된 화면입니다
      </div>

      <div className="flex min-h-[calc(100vh-1.75rem)]">
        <aside className="bg-card w-56 shrink-0 border-r">
          <div className="flex h-14 items-center gap-2 border-b px-5">
            <Link to="/signup-requests" className="flex items-center gap-2">
              <span className="grid size-6 place-items-center rounded-md bg-red-600 text-[11px] font-black text-white">
                W
              </span>
              <span className="text-sm font-bold tracking-tight">WFM 운영</span>
            </Link>
          </div>

          <nav className="flex flex-col gap-1 p-3">
            {NAV.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-secondary text-foreground'
                      : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
                  )
                }
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </NavLink>
            ))}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="bg-card flex h-14 shrink-0 items-center gap-3 border-b px-5">
            <span className="text-muted-foreground ml-auto text-xs">김창섭 · owner</span>
            <ThemeToggle />
            <button
              type="button"
              aria-label="로그아웃"
              className="text-muted-foreground hover:text-foreground grid size-9 place-items-center rounded-lg transition"
            >
              <LogOut className="size-4" />
            </button>
          </header>

          <main className="min-w-0 flex-1 p-5">{children}</main>
        </div>
      </div>
    </div>
  );
}
