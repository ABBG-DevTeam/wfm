import { Global, Inject, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { CacheService } from './cache.service';
import { REDIS_CLIENT, redisOptions } from './redis.constants';

/**
 * Redis 연결. 이 백엔드에서 Redis가 하는 일은 두 가지다:
 *  1) **전역 rate limit** — 인메모리 스토리지는 게이트웨이 복제본마다 따로 세서,
 *     replicas=2면 실제 허용량이 2배가 된다(docs/deployment.md에 한계로 적혀 있던 것).
 *  2) **대시보드 집계 캐시** — 요약 한 번에 집계 쿼리가 9개 돈다. 60초면 충분히 최신이다.
 *
 * Redis가 죽어도 앱은 살아 있어야 한다 — CacheService가 실패를 삼키고 원본을 조회한다.
 */
@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger('Redis');
        const client = new Redis(redisOptions(config));
        // 연결 실패로 프로세스가 죽지 않게 한다(unhandled error). 캐시는 없어도 되는 기능.
        client.on('error', (e) => logger.warn(`Redis 연결 오류: ${e.message}`));
        client.on('connect', () => logger.log('Redis 연결됨'));
        return client;
      },
    },
    CacheService,
  ],
  exports: [REDIS_CLIENT, CacheService],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /** 컨테이너 종료 시 커넥션을 정리한다 — 재배포를 반복하면 서버 쪽에 유령 연결이 쌓인다. */
  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}
