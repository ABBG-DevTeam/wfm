import { ExecutionContext, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppException, RESPONSE_CODE } from '@app/common';
import { RolesGuard } from './roles.guard';

function context(user: any): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
}

function guardWithRequired(required: string[] | undefined) {
  const reflector = { getAllAndOverride: () => required } as unknown as Reflector;
  return new RolesGuard(reflector);
}

describe('RolesGuard', () => {
  it('@Roles가 없으면 통과시킨다', () => {
    expect(guardWithRequired(undefined).canActivate(context({ role: 'member' }))).toBe(true);
  });

  it('필요 역할을 가지면 통과시킨다', () => {
    expect(guardWithRequired(['owner', 'admin']).canActivate(context({ role: 'admin' }))).toBe(true);
  });

  it('필요 역할이 없으면 403 AUTH_ROLE_REQUIRED', () => {
    try {
      guardWithRequired(['owner', 'admin']).canActivate(context({ role: 'member' }));
    } catch (e) {
      expect(e).toBeInstanceOf(AppException);
      expect((e as AppException).code).toBe(RESPONSE_CODE.AUTH_ROLE_REQUIRED);
      expect((e as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      // 어떤 역할이 필요한지 args로 넘겨야 번역문의 {roles} 자리가 채워진다
      expect((e as AppException).args).toEqual({ roles: 'owner/admin' });
      return;
    }
    throw new Error('예외가 발생하지 않았습니다.');
  });
});
