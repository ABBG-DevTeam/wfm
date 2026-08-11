import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { JwtModule } from '@nestjs/jwt';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { LoggerModule } from 'nestjs-pino';
import {
  AppI18nModule,
  gatewayEnvSchema,
  loggerOptions,
  redisOptions,
  resolveJwtSecret,
} from '@app/common';
import { HealthController } from './health.controller';
import { AuthProxyController } from './auth.proxy.controller';
import { MembersProxyController } from './members.proxy.controller';
import {
  AttendancesProxyController,
  CommitteesProxyController,
  ContractorsProxyController,
  DashboardProxyController,
  DiagnosticsProxyController,
  EngineersProxyController,
  EvaluationsProxyController,
  HealthRecordsProxyController,
  MachinesProxyController,
  NoticesProxyController,
  ReferencesProxyController,
  SitesProxyController,
  VocsProxyController,
} from './domain.proxy.controller';
import { FilesProxyController, AttachmentsProxyController } from './files.proxy.controller';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // 설정 실수는 부팅 때 잡는다 — 첫 요청에서 undefined가 URL로 들어가는 걸 막는다.
      validationSchema: gatewayEnvSchema,
    }),
    LoggerModule.forRoot(loggerOptions('gateway')),
    AppI18nModule, // 응답 메시지 국/영문
    HttpModule, // 다운스트림 서비스로 HTTP 전달용
    /**
     * 전역 rate limiting: IP당 1분에 100회.
     * REDIS_HOST가 있으면 Redis 스토리지를 쓴다 — 인메모리면 게이트웨이 복제본마다
     * 따로 세서 replicas=2일 때 실제 허용량이 2배가 된다.
     */
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [{ ttl: 60000, limit: 100 }],
        ...(config.get<string>('REDIS_HOST')
          ? { storage: new ThrottlerStorageRedisService(redisOptions(config) as any) }
          : {}),
      }),
    }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: resolveJwtSecret(config.get<string>('JWT_SECRET')),
      }),
    }),
  ],
  controllers: [
    HealthController,
    // ── 계정·인증 (뼈대) ──
    AuthProxyController,
    MembersProxyController,
    // ── 마스터 (설정) ──
    EvaluationsProxyController, // 평가표 = 진단 항목 마스터
    SitesProxyController, // 현장 + 라인 + 직무별 필수서류
    ContractorsProxyController, // 원도급사 / 하수급사
    EngineersProxyController, // 기술인 + 제출서류
    // ── 활동 ──
    DiagnosticsProxyController, // 진단 + 승인
    AttendancesProxyController,
    MachinesProxyController,
    CommitteesProxyController,
    HealthRecordsProxyController,
    // ── 콘텐츠 ──
    NoticesProxyController,
    ReferencesProxyController,
    VocsProxyController,
    // ── 파일·첨부 ──
    FilesProxyController,
    AttachmentsProxyController,
    // ── 대시보드 ──
    DashboardProxyController,
  ],
  providers: [
    JwtAuthGuard,
    RolesGuard,
    { provide: APP_GUARD, useClass: ThrottlerGuard }, // 전역 적용
  ],
})
export class AppModule {}
