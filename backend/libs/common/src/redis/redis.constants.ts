import type { ConfigService } from '@nestjs/config';
import type { RedisOptions } from 'ioredis';

/**
 * DI 토큰과 옵션 팩토리를 **모듈과 분리된 파일**에 둔다.
 *
 * 이유: `redis.module`이 `CacheService`를, `CacheService`가 토큰을 필요로 하는데
 * 토큰이 모듈 파일에 있으면 순환 import가 된다. webpack 번들에서는 그 순환 때문에
 * 데코레이터 평가 시점에 토큰이 `undefined`가 되고, Nest가 "can't resolve dependencies"로 죽는다.
 * (ts-node로 돌릴 때는 우연히 동작해서 컨테이너에 올린 뒤에야 터진다 — 그래서 분리해 둔다)
 */
export const REDIS_CLIENT = 'REDIS_CLIENT';

/** env → ioredis 옵션. throttler 스토리지도 같은 함수를 쓴다(설정이 갈라지지 않게). */
export function redisOptions(config: ConfigService): RedisOptions {
  return {
    host: config.get<string>('REDIS_HOST', 'localhost'),
    port: Number(config.get<number>('REDIS_PORT', 6379)),
    ...(config.get<string>('REDIS_PASSWORD')
      ? { password: config.get<string>('REDIS_PASSWORD') }
      : {}),
    // 끊겼을 때 명령을 무한정 큐에 쌓지 않는다 — 캐시 때문에 요청이 밀리면 본말전도.
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    retryStrategy: (times) => Math.min(times * 200, 3000),
  };
}
