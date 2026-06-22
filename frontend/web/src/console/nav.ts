/**
 * ── 상단 GNB 구조 ─────────────────────────────────────────────────────────
 * 가디언 `/admin/dashboard`의 `<nav class="header-nav">` 안에서 **최상위 `<li>`만**
 * 깊이 추적으로 파싱한 실제 트리다. 추측이 아니다.
 *
 * ⚠️ 처음엔 `<a>` 링크를 평면으로 긁어 계층이 사라진 상태에서 임의로 묶었다가 틀렸다
 * (출역현황·건설기계를 원도급사 하위로, 자료실·VOC를 최상위로 착각).
 *
 * **드롭다운은 4개뿐이다** — 대시보드 · 진단관리 · 공지사항 · 관리자.
 * 나머지 7개는 단일 링크다.
 *
 * `roles`는 원본 HTML에 남아 있던 개발자 주석의 노출 규칙을 옮긴 것이다
 * (예: "'원도급사' 메뉴는 관리자에서만 노출 부탁드립니다").
 * ─────────────────────────────────────────────────────────────────────────
 */
export type Role = 'admin' | 'above' | 'under';

export interface NavItem {
  /** i18n 키 (nav.*) */
  key: string;
  to?: string;
  children?: NavItem[];
  roles?: Role[];
}

export const NAV: NavItem[] = [
  { key: 'field', to: '/field' },
  {
    key: 'dashboard',
    children: [
      { key: 'dashboardAbove', to: '/dashboard/above' },
      { key: 'dashboardUnder', to: '/dashboard/under' },
      { key: 'dashboardEngineer', to: '/dashboard/engineer' },
    ],
  },
  // 원본 주석: "'원도급사' 메뉴는 관리자에서만 노출 부탁드립니다."
  { key: 'above', to: '/above', roles: ['admin'] },
  { key: 'aboveAttendance', to: '/attendance' },
  { key: 'aboveMachine', to: '/machine' },
  { key: 'under', to: '/under' },
  { key: 'engineer', to: '/engineer' },
  {
    key: 'diagnostic',
    children: [
      { key: 'diagnosticDeducted', to: '/diagnostic?point=deducted' },
      { key: 'diagnosticIncrease', to: '/diagnostic?point=increase' },
    ],
  },
  { key: 'evaluation', to: '/evaluation' },
  {
    // 자료실·VOC는 공지사항 **하위**다 (최상위가 아니다)
    key: 'notice',
    children: [
      { key: 'noticeUnder', to: '/notice/under' },
      { key: 'noticeEngineer', to: '/notice/engineer' },
      { key: 'reference', to: '/reference' },
      { key: 'voc', to: '/voc' },
    ],
  },
  {
    key: 'manager',
    roles: ['admin'], // 시스템 운영 메뉴는 관리자만
    children: [
      { key: 'managerInfo', to: '/manager' },
      { key: 'managerHistory', to: '/manager/history' },
    ],
  },
];

export function visibleNav(role: Role): NavItem[] {
  return NAV.filter((item) => !item.roles || item.roles.includes(role));
}
