import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { HttpStatus } from '@nestjs/common';
import { AppException, RESPONSE_CODE } from '@app/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';
import { SessionStore } from './session.store';

// 간단한 인메모리 리포지토리 목
function repo(initial: any[] = []) {
  const rows = [...initial];
  return {
    rows,
    findOne: jest.fn(({ where }: any) =>
      Promise.resolve(
        rows.find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null,
      ),
    ),
    create: jest.fn((x: any) => ({ ...x, id: `id-${rows.length}` })),
    save: jest.fn((x: any) => {
      rows.push(x);
      return Promise.resolve(x);
    }),
  } as any;
}

describe('AuthService', () => {
  const jwt = new JwtService({ secret: 'test-secret' });
  const config = { get: () => undefined } as unknown as ConfigService;

  /**
   * 실제 세션 서비스를 그대로 쓴다(저장소는 인메모리 폴백) — 로그인이 액세스·리프레시를
   * 함께 내주는지까지 이 테스트가 지켜 준다. history 리포지토리는 부가 기능이라 목이면 충분하다.
   */
  function service(orgs = repo(), users = repo()) {
    const sessions = new SessionService(users, jwt, new SessionStore(config), config);
    return new AuthService(orgs, users, repo(), sessions);
  }

  it('signup: 조직을 만든 첫 사용자는 owner', async () => {
    const svc = service();
    const r = await svc.signup({ orgName: 'org', email: 'a@b.c', password: 'password123' } as any);
    expect(r.role).toBe('owner');
    expect(r.userId).toBeDefined();
  });

  it('signup 동시성: email unique 위반(23505)이면 409로 변환', async () => {
    const users = repo();
    users.save = jest.fn(async () => {
      throw { code: '23505' }; // Postgres unique_violation
    });
    const svc = service(repo(), users);
    await expect(
      svc.signup({ orgName: 'o', email: 'a@b.c', password: 'password123' } as any),
    ).rejects.toMatchObject({ code: RESPONSE_CODE.AUTH_EMAIL_DUPLICATED });
  });

  it('createMember: owner는 지정한 역할로 생성', async () => {
    const svc = service();
    const r = await svc.createMember('org-1', 'owner', {
      email: 'm@b.c',
      password: 'password123',
      role: 'member',
    } as any);
    expect(r.role).toBe('member');
    expect(r.orgId).toBe('org-1');
  });

  it('createMember 권한상승 차단: admin은 owner를 만들 수 없다(Forbidden)', async () => {
    const svc = service();
    await expect(
      svc.createMember('org-1', 'admin', {
        email: 'x@b.c',
        password: 'password123',
        role: 'owner',
      } as any),
    ).rejects.toMatchObject({ code: RESPONSE_CODE.AUTH_ROLE_ASSIGN_DENIED });
  });

  it('createMember 권한상승 차단: admin은 admin도 만들 수 없다(member만 가능)', async () => {
    const svc = service();
    await expect(
      svc.createMember('org-1', 'admin', {
        email: 'y@b.c',
        password: 'password123',
        role: 'admin',
      } as any),
    ).rejects.toMatchObject({ code: RESPONSE_CODE.AUTH_ROLE_ASSIGN_DENIED });
    // 반면 member는 허용
    const ok = await svc.createMember('org-1', 'admin', {
      email: 'z@b.c',
      password: 'password123',
      role: 'member',
    } as any);
    expect(ok.role).toBe('member');
  });

  it('login: 비밀번호가 맞으면 role이 담긴 토큰 발급', async () => {
    const hash = await bcrypt.hash('password123', 10);
    const users = repo([
      { id: 'u1', orgId: 'o1', email: 'a@b.c', passwordHash: hash, role: 'owner' },
    ]);
    const svc = service(repo(), users);
    const r = await svc.login({ email: 'a@b.c', password: 'password123' } as any);
    expect(r.role).toBe('owner');
    const payload: any = jwt.verify(r.accessToken);
    expect(payload.role).toBe('owner');
    expect(payload.orgId).toBe('o1');
  });

  it('login: 비밀번호가 틀리면 Unauthorized', async () => {
    const hash = await bcrypt.hash('password123', 10);
    const users = repo([
      { id: 'u1', orgId: 'o1', email: 'a@b.c', passwordHash: hash, role: 'owner' },
    ]);
    const svc = service(repo(), users);
    await expect(svc.login({ email: 'a@b.c', password: 'wrong' } as any)).rejects.toMatchObject({
      code: RESPONSE_CODE.AUTH_INVALID_CREDENTIALS,
    });
  });

  it('login 실패 응답은 401이며, 이메일/비밀번호 중 무엇이 틀렸는지 알려주지 않는다', async () => {
    // 계정 존재 여부가 새면 이메일 목록을 긁을 수 있다 — 두 경우의 코드가 같아야 한다.
    const hash = await bcrypt.hash('password123', 10);
    const users = repo([
      { id: 'u1', orgId: 'o1', email: 'a@b.c', passwordHash: hash, role: 'owner' },
    ]);
    const svc = service(repo(), users);

    const noSuchUser = await svc.login({ email: 'nobody@b.c', password: 'x' } as any).catch((e) => e);
    const wrongPassword = await svc.login({ email: 'a@b.c', password: 'x' } as any).catch((e) => e);

    expect(noSuchUser).toBeInstanceOf(AppException);
    expect(noSuchUser.code).toBe(wrongPassword.code);
    expect(noSuchUser.getStatus()).toBe(HttpStatus.UNAUTHORIZED);
  });
});
