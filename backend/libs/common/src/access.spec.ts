import { isAdminRole, scopeByRole } from './access';

describe('scopeByRole — 행-수준 접근 정책', () => {
  it('owner: 조직 전체(tenant만)', () => {
    expect(scopeByRole({ orgId: 'o1', role: 'owner', userId: 'u1' })).toEqual({
      tenantId: 'o1',
    });
  });

  it('admin: 조직 전체 (userId 없어도)', () => {
    expect(scopeByRole({ orgId: 'o1', role: 'admin' })).toEqual({ tenantId: 'o1' });
  });

  it('member: 본인 소유만 (tenant + owner)', () => {
    expect(scopeByRole({ orgId: 'o1', role: 'member', userId: 'u1' })).toEqual({
      tenantId: 'o1',
      createdBy: 'u1',
    });
  });

  it('fail-closed: 관리자 아님 + userId 없음 → null', () => {
    expect(scopeByRole({ orgId: 'o1', role: 'member' })).toBeNull();
    expect(scopeByRole({ orgId: 'o1' })).toBeNull();
  });

  it('필드명 커스터마이즈 가능', () => {
    expect(
      scopeByRole({
        orgId: 'o1',
        role: 'member',
        userId: 'u1',
        tenantField: 'orgId',
        ownerField: 'ownerId',
      }),
    ).toEqual({ orgId: 'o1', ownerId: 'u1' });
  });

  it('isAdminRole', () => {
    expect(isAdminRole('owner')).toBe(true);
    expect(isAdminRole('admin')).toBe(true);
    expect(isAdminRole('member')).toBe(false);
    expect(isAdminRole(undefined)).toBe(false);
  });
});
