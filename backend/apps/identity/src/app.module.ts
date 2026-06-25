import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { identityEnvSchema, loggerOptions } from '@app/common';
import { AuthModule } from './auth/auth.module';
import { HealthController } from './health.controller';
import { migrations } from './migrations';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validationSchema: identityEnvSchema, // 설정 누락을 부팅 때 잡는다
    }),
    LoggerModule.forRoot(loggerOptions('identity')),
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
    AuthModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
