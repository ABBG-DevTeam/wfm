import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { HttpStatus } from '@nestjs/common';
import { AppException, RESPONSE_CODE } from '@app/common';
import { SessionService, parseTtlSeconds } from './session.service';
import { SessionStore } from './session.store';

/**
 * 세션 회전 규칙을 못으로 박는다. 셋 다 **틀려도 화면에서는 안 보이고**,
 * 보안 사고가 나야 드러나는 종류다.
 *  1) 리프레시는 1회용이다.
 *  2) 이미 쓴 리프레시가 다시 오면 그 사용자의 세션을 전부 끊는다.
 *  3) 액세스 토큰으로는 갱신할 수 없다(typ 검사).
 */
describe('SessionService — 리프레시 회전', () => {
  const user = { id: 'u-1', orgId: 'org-1', email: 'a@b.co', role: 'owner' } as any;

  /** REDIS_HOST가 없으면 SessionStore는 인메모리로 동작한다 — 그대로 테스트에 쓴다. */
  function build() {
    const jwt = new JwtService({ secret: 'test-secret' });
    const config = { get: (k: string) => (k === 'ACCESS_TOKEN_TTL' ? '15m' : undefined) } as ConfigService;
    const store = new SessionStore(config);
    const users = { findOne: jest.fn().mockResolvedValue(user) } as any;
    return { jwt, store, service: new SessionService(users, jwt, store, config), users };
  }

  async function expectAppException(p: Promise<unknown>, code: string, status: HttpStatus) {
    await expect(p).rejects.toBeInstanceOf(AppException);
    await p.catch((e: AppException) => {
      expect(e.code).toBe(code);
      expect(e.getStatus()).toBe(status);
    });
  }

  it('발급한 리프레시로 갱신하면 새 액세스·새 리프레시가 나온다', async () => {
    const { service } = build();
    const issued = await service.issue(user);
    const rotated = await service.rotate(issued.refreshToken);

    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.refreshToken).not.toBe(issued.refreshToken);
    expect(rotated.role).toBe('owner');
  });

  it('같은 리프레시를 두 번 쓰면 401 + 그 사용자 세션이 전부 폐기된다', async () => {
    const { service, store } = build();
    const first = await service.issue(user);
    const second = await service.issue(user); // 다른 기기 세션
    const rotated = await service.rotate(first.refreshToken);

    await expectAppException(
      service.rotate(first.refreshToken),
      RESPONSE_CODE.AUTH_SESSION_REVOKED,
      HttpStatus.UNAUTHORIZED,
    );

    // 회전으로 받은 것도, 다른 기기 것도 함께 죽는다 — 어느 쪽이 도둑인지 모르기 때문이다
    await expectAppException(
      service.rotate(rotated.refreshToken),
      RESPONSE_CODE.AUTH_SESSION_REVOKED,
      HttpStatus.UNAUTHORIZED,
    );
    await expectAppException(
      service.rotate(second.refreshToken),
      RESPONSE_CODE.AUTH_SESSION_REVOKED,
      HttpStatus.UNAUTHORIZED,
    );
    expect(await store.revokeAll(user.id)).toBe(0); // 남은 세션 없음
  });

  it('로그아웃한 세션으로는 갱신할 수 없다', async () => {
    const { service } = build();
    const issued = await service.issue(user);
    expect(await service.logout(issued.refreshToken)).toEqual({ revoked: 1 });

    await expectAppException(
      service.rotate(issued.refreshToken),
      RESPONSE_CODE.AUTH_SESSION_REVOKED,
      HttpStatus.UNAUTHORIZED,
    );
  });

  it('전 기기 로그아웃은 모든 세션을 끊는다', async () => {
    const { service } = build();
    const a = await service.issue(user);
    const b = await service.issue(user);
    expect(await service.logoutAll(user.id)).toEqual({ revoked: 2 });

    await expectAppException(service.rotate(a.refreshToken), RESPONSE_CODE.AUTH_SESSION_REVOKED, HttpStatus.UNAUTHORIZED);
    await expectAppException(service.rotate(b.refreshToken), RESPONSE_CODE.AUTH_SESSION_REVOKED, HttpStatus.UNAUTHORIZED);
  });

  it('액세스 토큰으로는 갱신할 수 없다 (typ 검사)', async () => {
    const { service } = build();
    const issued = await service.issue(user);

    await expectAppException(
      service.rotate(issued.accessToken),
      RESPONSE_CODE.AUTH_REFRESH_INVALID,
      HttpStatus.UNAUTHORIZED,
    );
  });

  it('쿠키가 없으면(토큰 미전달) 401 AUTH_REFRESH_REQUIRED', async () => {
    const { service } = build();
    await expectAppException(
      service.rotate(undefined),
      RESPONSE_CODE.AUTH_REFRESH_REQUIRED,
      HttpStatus.UNAUTHORIZED,
    );
  });

  it('삭제된 계정의 리프레시는 거부된다 (회전 시점에 사용자를 다시 읽는다)', async () => {
    const { service, users } = build();
    const issued = await service.issue(user);
    users.findOne.mockResolvedValueOnce(null);

    await expectAppException(
      service.rotate(issued.refreshToken),
      RESPONSE_CODE.AUTH_REFRESH_INVALID,
      HttpStatus.UNAUTHORIZED,
    );
  });

  /**
   * 저장소 장애를 "세션 없음"으로 읽으면 멀쩡한 사용자가 재사용 감지에 걸려 전 세션이 날아간다.
   * 장애는 503으로 구분해야 한다 — 사용자는 다시 로그인하면 되고, 남의 세션은 안 죽는다.
   */
  it('세션 저장소가 죽으면 갱신은 503 (재사용 감지로 오인하지 않는다)', async () => {
    const { service, store } = build();
    const issued = await service.issue(user);
    jest.spyOn(store, 'consume').mockRejectedValueOnce(new Error('redis down'));
    const revokeAll = jest.spyOn(store, 'revokeAll');

    await expectAppException(
      service.rotate(issued.refreshToken),
      RESPONSE_CODE.SERVICE_UNAVAILABLE,
      HttpStatus.SERVICE_UNAVAILABLE,
    );
    expect(revokeAll).not.toHaveBeenCalled();
  });

  it('세션을 저장하지 못하면 토큰을 주지 않는다 (503)', async () => {
    const { service, store } = build();
    jest.spyOn(store, 'create').mockRejectedValueOnce(new Error('redis down'));
    await expectAppException(
      service.issue(user) as Promise<unknown>,
      RESPONSE_CODE.SERVICE_UNAVAILABLE,
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  });

  it('로그아웃은 멱등이다 — 깨진 토큰·빈 값도 에러를 내지 않는다', async () => {
    const { service } = build();
    expect(await service.logout(undefined)).toEqual({ revoked: 0 });
    expect(await service.logout('not-a-jwt')).toEqual({ revoked: 0 });
  });
});

describe('parseTtlSeconds', () => {
  it.each([
    ['15m', 900],
    ['1h', 3600],
    ['7d', 604800],
    ['30s', 30],
    ['900', 900],
  ])('%s → %d초', (input, expected) => {
    expect(parseTtlSeconds(input, 1)).toBe(expected);
  });

  it('해석할 수 없으면 기본값을 쓴다 — 잘못된 설정이 수명 0이 되면 안 된다', () => {
    expect(parseTtlSeconds('', 900)).toBe(900);
    expect(parseTtlSeconds('fifteen minutes', 900)).toBe(900);
  });
});
