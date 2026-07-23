import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from './redis.constants';

/**
 * 읽기 캐시.
 *
 * 설계 원칙: **캐시는 있으면 좋은 것이지 없으면 안 되는 것이 아니다.**
 * Redis가 죽었거나 느리면 조용히 무시하고 원본을 조회한다 — 캐시 장애가 서비스 장애가 되면 안 된다.
 * (그래서 모든 Redis 호출이 try/catch로 감싸여 있고, 실패는 warn 로그만 남긴다)
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /**
   * 캐시에 있으면 그걸, 없으면 loader를 실행해 채운 뒤 돌려준다.
   *
   *   const risk = await cache.wrap(`risk:${orgId}`, 60, () => this.computeRisk(orgId));
   *
   * @param ttlSeconds 만료(초). 대시보드 집계는 60초면 충분하다 — 그 사이 들어온 점검 1건이
   *                   현장 위험도를 뒤집지 않고, 관리자가 새로고침을 연타해도 DB가 안 흔들린다.
   */
  async wrap<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;

    const fresh = await loader();
    await this.set(key, fresh, ttlSeconds);
    return fresh;
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.redis.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch (e: any) {
      this.logger.warn(`캐시 조회 실패 (무시하고 원본 조회): ${key} — ${e.message}`);
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (e: any) {
      this.logger.warn(`캐시 저장 실패 (무시): ${key} — ${e.message}`);
    }
  }

  /**
   * ── 접두사로 무효화 ───────────────────────────────────────────────────
   * 쓰기 후 그 조직의 집계 캐시를 통째로 버릴 때 쓴다.
   *
   *   await cache.invalidate(`dashboard:${orgId}:`)
   *
   * TTL만 믿으면 **방금 고친 값이 최대 60초 동안 화면에 안 나온다.** 사용자는 저장이
   * 안 된 줄 알고 다시 저장한다 — 실제로 재현한 문제다. 집계는 캐시해도 되지만,
   * "내가 방금 한 일"은 즉시 보여야 한다.
   *
   * `KEYS` 대신 `SCAN`을 쓴다. KEYS는 키가 많아지면 Redis를 통째로 블로킹한다.
   * 삭제는 UNLINK(비동기 해제) — 큰 키를 지울 때 이벤트 루프를 잡아 두지 않는다.
   */
  async invalidate(prefix: string): Promise<number> {
    let cursor = '0';
    let removed = 0;
    try {
      do {
        const [next, keys] = await this.redis.scan(
          cursor,
          'MATCH',
          `${prefix}*`,
          'COUNT',
          200,
        );
        cursor = next;
        if (keys.length) {
          await this.redis.unlink(...keys);
          removed += keys.length;
        }
      } while (cursor !== '0');
    } catch (e: any) {
      // 캐시는 있으면 좋은 것이다 — 무효화 실패로 쓰기가 실패하면 안 된다.
      // 최악의 경우 TTL(60초)이 지나면 어차피 사라진다.
      this.logger.warn(`캐시 무효화 실패 (무시): ${prefix}* — ${e.message}`);
    }
    return removed;
  }
}
