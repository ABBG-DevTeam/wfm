import { ExecutionContext, HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppException, RESPONSE_CODE } from '@app/common';
import { JwtAuthGuard } from './jwt-auth.guard';

function context(headers: Record<string, string>) {
  const req: any = { headers };
  return {
    req,
    ctx: {
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext,
  };
}

/** AppException을 코드·상태까지 확인한다 — 프론트가 code로 분기하므로 코드가 계약이다. */
function expectAppException(fn: () => unknown, code: string, status: HttpStatus) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppException);
    expect((e as AppException).code).toBe(code);
    expect((e as AppException).getStatus()).toBe(status);
    return;
  }
  throw new Error('예외가 발생하지 않았습니다.');
}

describe('JwtAuthGuard', () => {
  const jwt = new JwtService({ secret: 'test-secret' });
  const guard = new JwtAuthGuard(jwt);

  it('Bearer 토큰이 없으면 401 AUTH_TOKEN_REQUIRED', () => {
    expectAppException(
      () => guard.canActivate(context({}).ctx),
      RESPONSE_CODE.AUTH_TOKEN_REQUIRED,
      HttpStatus.UNAUTHORIZED,
    );
  });

  it('잘못된 토큰이면 401 AUTH_TOKEN_INVALID', () => {
    expectAppException(
      () => guard.canActivate(context({ authorization: 'Bearer invalid' }).ctx),
      RESPONSE_CODE.AUTH_TOKEN_INVALID,
      HttpStatus.UNAUTHORIZED,
    );
  });

  it('유효한 토큰이면 통과하고 req.user에 신원·역할을 채운다', () => {
    const token = jwt.sign({ sub: 'u1', orgId: 'o1', email: 'a@b.c', role: 'owner' });
    const { req, ctx } = context({ authorization: `Bearer ${token}` });
    expect(guard.canActivate(ctx)).toBe(true);
    expect(req.user).toEqual({ userId: 'u1', orgId: 'o1', email: 'a@b.c', role: 'owner' });
  });

  /**
   * 리프레시 토큰은 같은 비밀키로 서명된다 — 서명만 보면 통과한다.
   * 이 검사가 없으면 14일짜리 토큰이 모든 API를 여는 열쇠가 된다.
   */
  it('리프레시 토큰을 Bearer로 쓰면 401 AUTH_TOKEN_INVALID', () => {
    const refresh = jwt.sign({ sub: 'u1', jti: 'j1', typ: 'refresh' });
    expectAppException(
      () => guard.canActivate(context({ authorization: `Bearer ${refresh}` }).ctx),
      RESPONSE_CODE.AUTH_TOKEN_INVALID,
      HttpStatus.UNAUTHORIZED,
    );
  });
});
