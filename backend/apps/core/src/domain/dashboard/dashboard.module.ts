import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RedisModule } from '@app/common';
import { Diagnostic } from '../../entities/diagnostic.entity';
import { Contractor } from '../../entities/contractor.entity';
import { Engineer } from '../../entities/engineer.entity';
import { Site } from '../../entities/site.entity';
import { EngineersModule } from '../engineers/engineers.module';
import { AttendancesModule } from '../attendances/attendances.module';
import { MachinesModule } from '../machines/machines.module';
import { CommitteesModule } from '../committees/committees.module';
import { HealthRecordsModule } from '../health/health-records.module';
import { ContentsModule } from '../contents/contents.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

/**
 * 대시보드는 거의 모든 도메인을 읽는다. 각 서비스를 다시 구현하지 않고
 * **exports된 집계 메서드를 재사용**한다 — 같은 숫자가 두 곳에서 다르게 계산되는 걸 막는다.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Diagnostic, Contractor, Engineer, Site]),
    RedisModule,
    EngineersModule,
    AttendancesModule,
    MachinesModule,
    CommitteesModule,
    HealthRecordsModule,
    ContentsModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
