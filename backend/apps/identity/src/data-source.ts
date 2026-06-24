import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Organization } from './entities/organization.entity';
import { User } from './entities/user.entity';
import { LoginHistory } from './entities/login-history.entity';

/**
 * TypeORM CLI 전용 DataSource — 마이그레이션 생성/실행/되돌리기에 쓴다.
 * (앱 런타임 연결은 app.module.ts의 TypeOrmModule 설정을 사용)
 */
export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL || 'postgres://app:app@localhost:5433/identity',
  entities: [Organization, User, LoginHistory],
  migrations: ['apps/identity/src/migrations/[0-9]*.ts'], // 타임스탬프 파일만 (배럴 index.ts 제외)
});
