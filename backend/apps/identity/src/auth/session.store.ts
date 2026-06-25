import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '@app/common';

/**
 * ── 리프레시 세션 저장소 ──────────────────────────────────────────────────
 * 세션 하나 = 리프레시 토큰 하나 = Redis 키 하나 (`session:{userId}:{jti}`).
 * TTL이 곧 리프레시 만료라 만료 정리를 따로 돌 필요가 없다.
 *
 * **캐시가 아니다 — 실패를 삼키면 안 된다.** `CacheService`는 Redis가 죽으면 조용히
 * 원본을 조회하지만, 세션에서 같은 짓을 하면 "폐기한 세션이 되살아난다"(로그아웃·도난
 * 대응이 무력화된다). 그래서 Redis를 쓰기로 한 상태에서 Redis가 죽으면 **fail-closed**로
 * 던지고, 사용자는 재로그인한다. 액세스 토큰 검증(게이트웨이)은 Redis를 안 보므로
 * 15분짜리 기존 세션은 계속 동작한다 — 장애 시 전면 로그아웃이 되지는 않는다.
 *
 * REDIS_HOST가 아예 없으면(로컬 단일 프로세스 개발) 인메모리로 폴백한다 —
 * rate limit이 같은 방식이다. 복제본이 둘 이상이면 세션이 갈리므로 운영은 Redis 필수.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class SessionStore {
  private readonly logger = new Logger(SessionStore.name);
  /** REDIS_HOST 미설정 시에만 쓰는 폴백. 값은 만료 시각(ms). */
  private readonly memory = new Map<string, number>();
  private readonly useRedis: boolean;

  constructor(
    config: ConfigService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {
    this.useRedis = Boolean(config.get<string>('REDIS_HOST') && this.redis);
    if (!this.useRedis) {
      this.logger.warn(
        'REDIS_HOST가 없어 리프레시 세션을 인메모리로 보관한다 — 프로세스 재시작·복제본 확장 시 세션이 끊긴다(개발 전용).',
      );
    }
  }

  private key(userId: string, jti: string) {
    return `session:${userId}:${jti}`;
  }

  /** 세션 생성. ttlSeconds 뒤 자동 소멸한다. */
  async create(userId: string, jti: string, ttlSeconds: number): Promise<void> {
    if (!this.useRedis) {
      this.memory.set(this.key(userId, jti), Date.now() + ttlSeconds * 1000);
      return;
    }
    await this.redis!.set(this.key(userId, jti), '1', 'EX', ttlSeconds);
  }

  /**
   * 세션을 **1회용으로 소비**한다. 살아 있었으면 true, 없으면 false.
   *
   * DEL의 반환값으로 판정하는 게 핵심이다 — GET 후 DEL로 나누면 두 요청이 같은 토큰으로
   * 동시에 통과해(경쟁) 회전이 갈라진다. 이 원자성이 재사용 감지의 근거다.
   */
  async consume(userId: string, jti: string): Promise<boolean> {
    if (!this.useRedis) {
      const k = this.key(userId, jti);
      const expires = this.memory.get(k);
      this.memory.delete(k);
      return Boolean(expires && expires > Date.now());
    }
    return (await this.redis!.del(this.key(userId, jti))) === 1;
  }

  async revoke(userId: string, jti: string): Promise<void> {
    if (!this.useRedis) {
      this.memory.delete(this.key(userId, jti));
      return;
    }
    await this.redis!.del(this.key(userId, jti));
  }

  /**
   * 그 사용자의 세션 전부 폐기 — 전 기기 로그아웃, 그리고 **토큰 재사용이 감지됐을 때**.
   * SCAN으로 훑는다(KEYS는 Redis를 통째로 멈춘다).
   */
  async revokeAll(userId: string): Promise<number> {
    const pattern = this.key(userId, '*');
    if (!this.useRedis) {
      const prefix = this.key(userId, '');
      let n = 0;
      for (const k of [...this.memory.keys()]) {
        if (k.startsWith(prefix)) {
          this.memory.delete(k);
          n++;
        }
      }
      return n;
    }

    let cursor = '0';
    let removed = 0;
    do {
      const [next, keys] = await this.redis!.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = next;
      if (keys.length) removed += await this.redis!.del(...keys);
    } while (cursor !== '0');
    return removed;
  }
}
