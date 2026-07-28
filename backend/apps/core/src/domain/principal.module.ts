import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Contractor } from '../entities/contractor.entity';
import { Engineer } from '../entities/engineer.entity';
import { Site } from '../entities/site.entity';
import { PrincipalService } from './principal';
import { PrincipalScopeService } from './principal.guard';

/**
 * 주체 해석은 **거의 모든 도메인이 쓴다** — 목록마다 소속 제한을 걸어야 하기 때문이다.
 * 모듈마다 import를 반복하면 새 모듈에서 빠뜨리고, 빠뜨린 그 리소스만 전사 데이터를 준다.
 * 그래서 전역(@Global)으로 둔다. 전역은 남용하면 안 되지만, **모든 곳에서 필요한
 * 횡단 관심사**가 정확히 그 예외다.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Contractor, Engineer, Site])],
  providers: [PrincipalService, PrincipalScopeService],
  exports: [PrincipalService, PrincipalScopeService],
})
export class PrincipalModule {}
