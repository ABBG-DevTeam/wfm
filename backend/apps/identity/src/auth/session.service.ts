import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AppException, RESPONSE_CODE } from '@app/common';
import { User } from '../entities/user.entity';
import { SessionStore } from './session.store';

/**
 * ── 토큰 발급·회전 ────────────────────────────────────────────────────────
 * 토큰이 두 개다. 역할이 다르므로 수명도 저장 위치도 다르다.
 *
 *  · **액세스 토큰**(기본 15분) — 모든 API 호출에 붙는다. 서버에 상태가 없어
 *    검증이 싸다. 짧게 잡는 이유: 로그아웃·권한변경이 반영되기까지의 최대 지연이
 *    곧 이 수명이다(게이트웨이는 Redis를 보지 않는다).
 *  · **리프레시 토큰**(기본 14일) — `/auth/refresh`에서만 쓴다. jti가 Redis 세션 키로
 *    남아 있어야 유효하다 → **서버가 즉시 끊을 수 있는 유일한 지점**이 여기다.
 *    게이트웨이가 httpOnly 쿠키로만 실어 보내므로 JS가 읽지 못한다.
 *
 * **회전(rotation)**: 리프레시는 한 번 쓰면 죽고 새 것이 나온다.
 * **재사용 감지**: 이미 쓴 리프레시가 다시 오면(=복제본이 돌아다닌다는 뜻) 그 사용자의
 * 세션을 **전부** 폐기한다. 훔친 쪽이 먼저 쓰든 원래 주인이 먼저 쓰든, 뒤에 온 쪽이
 * 걸리면서 양쪽 다 끊긴다 — 조용히 공유되는 것보다 낫다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  /** 액세스 토큰 수명(초). 로그아웃이 실제로 먹히기까지의 최대 지연이기도 하다. */
  private readonly accessTtlSec: number;
  /** 리프레시 수명(초) — JWT exp와 Redis TTL을 같은 값으로 맞춘다. */
  private readonly refreshTtlSec: number;

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
    private readonly sessions: SessionStore,
    config: ConfigService,
  ) {
    this.accessTtlSec = parseTtlSeconds(config.get<string>('ACCESS_TOKEN_TTL'), 15 * 60);
    this.refreshTtlSec = Number(config.get<number>('REFRESH_TOKEN_TTL_SECONDS') ?? 14 * 24 * 3600);
  }

  /**
   * 로그인·가입·회전이 공통으로 쓰는 발급 지점.
   * 세션 저장에 실패하면 **토큰을 주지 않는다**(503). 토큰만 주고 세션이 없으면
   * 첫 갱신에서 "재사용 감지"로 몰려 전 세션이 폐기된다 — 조용히 더 나쁜 상태가 된다.
   */
  async issue(user: Pick<User, 'id' | 'orgId' | 'email' | 'role'>) {
    const jti = randomUUID();
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(
        { sub: user.id, orgId: user.orgId, email: user.email, role: user.role },
        { expiresIn: this.accessTtlSec },
      ),
      // 리프레시에는 **신원을 최소로만** 담는다 — 역할은 회전할 때 DB에서 다시 읽는다.
      // 담아 두면 권한을 낮춘 계정이 14일 동안 옛 역할로 갱신된다.
      this.jwt.signAsync({ sub: user.id, jti, typ: 'refresh' }, { expiresIn: this.refreshTtlSec }),
    ]);
    try {
      await this.sessions.create(user.id, jti, this.refreshTtlSec);
    } catch (e: any) {
      this.logger.error(`세션 저장 실패 — 로그인/갱신을 거부한다: ${e?.message}`);
      throw AppException.unavailable(RESPONSE_CODE.SERVICE_UNAVAILABLE);
    }
    return { accessToken, refreshToken, refreshExpiresIn: this.refreshTtlSec };
  }

  /** 리프레시 → 새 액세스 + 새 리프레시. 쓴 토큰은 그 자리에서 죽는다. */
  async rotate(refreshToken: string | undefined) {
    const claims = this.verifyRefresh(refreshToken);

    // 저장소가 죽었을 때 "세션이 없다"로 해석하면 멀쩡한 사용자를 재사용 감지로 몰아
    // 전 세션을 폐기한다. 그래서 장애는 장애로(503) 구분해 던진다 — **fail-closed지만 오탐은 아니다**.
    let alive: boolean;
    try {
      alive = await this.sessions.consume(claims.sub, claims.jti);
    } catch (e: any) {
      this.logger.error(`세션 조회 실패 — 갱신을 거부한다: ${e?.message}`);
      throw AppException.unavailable(RESPONSE_CODE.SERVICE_UNAVAILABLE);
    }
    if (!alive) {
      // 서명·만료는 멀쩡한데 세션이 없다 = 이미 쓴 토큰이 다시 왔다(복제 정황).
      // 로그아웃된 세션도 여기로 오지만, 둘을 구분할 방법이 없으니 안전한 쪽으로 처리한다.
      const revoked = await this.sessions.revokeAll(claims.sub);
      this.logger.warn(`리프레시 재사용 감지 — 사용자 ${claims.sub}의 세션 ${revoked}개 폐기`);
      throw AppException.unauthorized(RESPONSE_CODE.AUTH_SESSION_REVOKED);
    }

    // 회전 시점에 사용자를 다시 읽는다 — 삭제된 계정·바뀐 역할이 여기서 걸러진다.
    const user = await this.users.findOne({ where: { id: claims.sub } });
    if (!user) throw AppException.unauthorized(RESPONSE_CODE.AUTH_REFRESH_INVALID);

    const issued = await this.issue(user);
    return { ...issued, userId: user.id, orgId: user.orgId, email: user.email, role: user.role };
  }

  /**
   * 로그아웃 — 그 세션 하나만 끊는다.
   * 토큰이 깨졌거나 이미 만료됐어도 **성공으로 친다**(멱등). 로그아웃이 에러를 내면
   * 화면은 로그아웃을 못 한 것처럼 보이는데, 정작 목표(그 세션 무효화)는 이미 이뤄져 있다.
   */
  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return { revoked: 0 };
    try {
      // 만료된 토큰도 파싱은 해서 정리한다 — 남은 Redis 키를 지울 수 있으면 지운다.
      const claims = this.jwt.verify<RefreshClaims>(refreshToken, { ignoreExpiration: true });
      if (claims?.typ !== 'refresh' || !claims.jti) return { revoked: 0 };
      await this.sessions.revoke(claims.sub, claims.jti);
      return { revoked: 1 };
    } catch {
      return { revoked: 0 };
    }
  }

  /** 전 기기 로그아웃 — 비밀번호 유출이 의심될 때 사용자가 스스로 끊는 경로. */
  async logoutAll(userId: string) {
    return { revoked: await this.sessions.revokeAll(userId) };
  }

  /** 리프레시 토큰 검증. **액세스 토큰이 여기로 오는 걸 막는 게 핵심**(typ 확인). */
  private verifyRefresh(token: string | undefined): RefreshClaims {
    if (!token) throw AppException.unauthorized(RESPONSE_CODE.AUTH_REFRESH_REQUIRED);
    let claims: RefreshClaims;
    try {
      claims = this.jwt.verify<RefreshClaims>(token);
    } catch {
      throw AppException.unauthorized(RESPONSE_CODE.AUTH_REFRESH_INVALID);
    }
    if (claims.typ !== 'refresh' || !claims.jti || !claims.sub) {
      throw AppException.unauthorized(RESPONSE_CODE.AUTH_REFRESH_INVALID);
    }
    return claims;
  }
}

interface RefreshClaims {
  sub: string;
  jti: string;
  typ?: string;
}

/**
 * `15m` · `1h` · `900`(초) 표기를 초로 바꾼다.
 * jsonwebtoken도 문자열을 받지만 **초로 통일**해 둔다 — 리프레시는 Redis TTL과 같은 값을
 * 써야 해서 어차피 숫자가 필요하고, 두 표기를 섞으면 한쪽만 바꿔 놓고 못 알아챈다.
 */
export function parseTtlSeconds(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const m = /^(\d+)\s*([smhd])?$/i.exec(value.trim());
  if (!m) return fallback;
  const n = Number(m[1]);
  const unit = (m[2] ?? 's').toLowerCase();
  return n * ({ s: 1, m: 60, h: 3600, d: 86400 } as Record<string, number>)[unit];
}
