import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { coreEnvSchema, loggerOptions, RedisModule, StorageModule } from '@app/common';
import { HealthController } from './health.controller';
import { CacheInvalidationInterceptor } from './domain/dashboard/cache-invalidation.interceptor';
import { migrations } from './migrations';

import { PrincipalModule } from './domain/principal.module';

// ── 마스터 ──
import { EvaluationsModule } from './domain/evaluations/evaluations.module';
import { SitesModule } from './domain/sites/sites.module';
import { ContractorsModule } from './domain/contractors/contractors.module';
import { EngineersModule } from './domain/engineers/engineers.module';
// ── 활동 ──
import { DiagnosticsModule } from './domain/diagnostics/diagnostics.module';
import { AttendancesModule } from './domain/attendances/attendances.module';
import { MachinesModule } from './domain/machines/machines.module';
import { CommitteesModule } from './domain/committees/committees.module';
import { HealthRecordsModule } from './domain/health/health-records.module';
// ── 콘텐츠·파일·집계 ──
import { ContentsModule } from './domain/contents/contents.module';
import { FilesModule } from './domain/files/files.module';
import { DashboardModule } from './domain/dashboard/dashboard.module';

/**
 * ── 안전관리 도메인 코어 ──────────────────────────────────────────────────
 * 도메인 모듈은 전부 `domain/` 아래에 있다 — 다른 제품으로 포크할 때 갈아끼우는 경계.
 *
 * 의존 방향이 한 줄로 흐른다:
 *   평가표 → 현장(진단표 배정·필수서류) → 업체·기술인 → 진단 → 대시보드
 * 평가표가 없으면 현장이 진단표를 배정할 수 없고, 그러면 진단을 등록할 수 없다.
 * **초기 세팅도 이 순서로 해야 한다.**
 * ─────────────────────────────────────────────────────────────────────────
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validationSchema: coreEnvSchema, // 설정 누락을 부팅 때 잡는다
    }),
    LoggerModule.forRoot(loggerOptions('core')),
    RedisModule, // 대시보드 집계 캐시
    StorageModule, // 파일 저장소(S3 presigned)
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.get<string>('DATABASE_URL'),
        autoLoadEntities: true,
        // 스키마는 마이그레이션으로 관리한다. synchronize는 데이터 손실 위험이 있어 끔.
        synchronize: false,
        migrations,
        migrationsRun: true, // 부팅 시 미적용 마이그레이션을 순서대로 자동 실행
      }),
    }),

    // 주체 해석 (전역) — 목록마다 소속 제한을 걸어야 해서 거의 모든 모듈이 쓴다
    PrincipalModule,

    // ── 마스터 (설정) ──
    EvaluationsModule, // 평가표 = 진단 항목 마스터
    SitesModule, // 현장 + 라인 + 직무별 필수서류
    ContractorsModule, // 원도급사 / 하수급사
    EngineersModule, // 기술인 + 제출서류(서류 신호등)

    // ── 활동 ──
    DiagnosticsModule, // 진단 (가점/감점 × 개인/업체) + 승인
    AttendancesModule, // 출역현황 (일자별 집계)
    MachinesModule, // 건설기계
    CommitteesModule, // 산업안전보건위원회
    HealthRecordsModule, // 보건관리

    // ── 콘텐츠 ──
    ContentsModule, // 공지 · 자료실 · VOC

    // ── 파일·집계 ──
    FilesModule,
    DashboardModule,
  ],
  controllers: [HealthController],
  providers: [
    /**
     * 쓰기가 성공하면 그 조직의 대시보드 캐시를 버린다.
     * 전역에 두는 이유는 인터셉터 파일 주석 참고 — 서비스마다 부르게 하면 빠뜨린다.
     */
    { provide: APP_INTERCEPTOR, useClass: CacheInvalidationInterceptor },
  ],
})
export class AppModule {}
