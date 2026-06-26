import type { Role } from './roles';

/** 조직 전체를 열람할 수 있는 "관리자" 역할. (그 외 역할은 본인 소유 행만) */
export const ADMIN_ROLES: Role[] = ['owner', 'admin'];

export function isAdminRole(role?: string): boolean {
  return role === 'owner' || role === 'admin';
}

/**
 * ── 행(row)-수준 접근 정책의 단일 지점 ──────────────────────────────
 * 2단계 접근통제용 where 조각을 만든다. 모든 도메인 서비스의 "목록/조회"가 이걸 쓴다.
 *
 *  1차(조직 격리, 불변식): 항상 { [tenantField]: orgId } 를 강제한다. 절대 풀지 말 것.
 *  2차(역할 스코프): 관리자(owner/admin)는 조직 전체, 그 외는 { [ownerField]: userId } 로 본인 소유만.
 *
 * 반환 null = 접근 불가(fail-closed). 관리자가 아닌데 userId가 없으면 호출부가 "빈 결과"를 돌려줘야 한다.
 *  (TypeORM where에 undefined를 넣으면 그 조건이 통째로 무시돼 전체가 새어나가므로, 명시적으로 막는다.)
 *
 * 포크(각 제품)에서 권한 규칙이 달라지면 **여기를 고친다.**
 *  예) 새 관리자 역할 추가 → ADMIN_ROLES 수정
 *      '본인 소유' 기준 변경 → ownerField 또는 조건 변경
 *      부서/프로젝트 멤버십 기반 접근 → 이 함수에서 추가 조건 구성(필요 시 멤버십 조회 주입)
 * 라우트 단위 권한(누가 이 API를 부를 수 있나)은 게이트웨이의 @Roles 데코레이터로 따로 관리한다.
 * ─────────────────────────────────────────────────────────────────
 */
export function scopeByRole(opts: {
  orgId: string;
  role?: string;
  userId?: string;
  /** 조직 격리 컬럼. 기본 'tenantId' */
  tenantField?: string;
  /** 소유자 컬럼. 기본 'createdBy' */
  ownerField?: string;
}): Record<string, string> | null {
  const tenantField = opts.tenantField ?? 'tenantId';
  const ownerField = opts.ownerField ?? 'createdBy';
  const base = { [tenantField]: opts.orgId };

  if (isAdminRole(opts.role)) return base;
  if (!opts.userId) return null; // fail-closed
  return { ...base, [ownerField]: opts.userId };
}
