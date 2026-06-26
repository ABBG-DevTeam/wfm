// 조직 내 역할(RBAC). 두 서비스(identity 발급 / gateway 검증)가 공유한다.
export const ROLES = ['owner', 'admin', 'member'] as const;
export type Role = (typeof ROLES)[number];

/**
 * 멤버 생성 시 "자기보다 높은 역할은 부여할 수 없다"는 권한상승 방지 규칙.
 *  - owner : 모든 역할 부여 가능 (owner/admin/member)
 *  - admin : member만 부여 가능 (admin·owner는 불가 → admin이 owner를 만드는 상승 차단)
 *  - 그 외 : 부여 불가
 * 포크 시 정책이 다르면 이 한 함수만 고친다(권한 커스터마이즈 단일 지점).
 */
export function canAssignRole(caller: string | undefined, target: string): boolean {
  if (caller === 'owner') return true;
  if (caller === 'admin') return target === 'member';
  return false;
}
