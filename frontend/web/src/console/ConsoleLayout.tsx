import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

import Sidebar, { SIDEBAR_WIDTH, SIDEBAR_WIDTH_COLLAPSED } from './Sidebar';
import Topbar from './Topbar';

/**
 * ── 콘솔 셸 ───────────────────────────────────────────────────────────────
 * 사이드바(고정) + 상단 바(sticky) + 본문.
 *
 * 사이드바를 `fixed`로 두고 본문에 여백을 주는 구조다. flex로 나란히 놓으면
 * 사이드바가 본문과 함께 스크롤돼서 긴 표를 볼 때 메뉴가 화면 밖으로 나간다.
 *
 * 본문 폭은 제한하지 않는다 — 진단 목록이 8열이고 대시보드가 3열 위젯이라
 * 넓은 화면을 그대로 써야 한다. 읽기 위주 화면(상세·폼)은 각자 max-w를 준다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export default function ConsoleLayout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();

  /**
   * 사이드바 접힘 상태를 본문 여백에 반영한다.
   * 사이드바가 localStorage에 쓰고 여기서 읽는다 — 상태를 위로 올려 prop으로
   * 내리는 게 정석이지만, 접기는 드문 동작이고 새로고침 후에도 유지돼야 해서
   * 어차피 저장이 필요하다. 저장소를 단일 출처로 삼는 쪽이 상태가 두 벌이 되지 않는다.
   */
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('wfm.sidebar.collapsed') === '1',
  );
  useEffect(() => {
    const sync = () => setCollapsed(localStorage.getItem('wfm.sidebar.collapsed') === '1');
    window.addEventListener('storage', sync); // 다른 탭
    // 같은 탭에서는 storage 이벤트가 안 온다 → 클릭 직후 다음 프레임에 확인
    const onClick = () => requestAnimationFrame(sync);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('click', onClick);
    };
  }, []);

  // 화면 이동 시 맨 위로 — 긴 목록을 스크롤하다 상세로 들어가면 중간에서 시작한다
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="bg-background min-h-screen">
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <div
        className="shell-main flex min-h-screen flex-col transition-[margin] duration-200"
        style={{ ['--shell-ml' as string]: `${collapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH}px` }}
      >
        <Topbar onOpenMobileNav={() => setMobileOpen(true)} />
        <main className="min-w-0 flex-1 p-3 md:p-5">{children}</main>
      </div>
    </div>
  );
}
