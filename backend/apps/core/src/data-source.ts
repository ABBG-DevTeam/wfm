import 'reflect-metadata';
import { DataSource } from 'typeorm';
import * as entities from './entities';

/**
 * TypeORM CLI 전용 DataSource — 마이그레이션 생성/실행/되돌리기에 쓴다.
 * (앱 런타임 연결은 app.module.ts의 TypeOrmModule 설정을 사용)
 *
 * 엔티티는 배럴(entities/index.ts)에서 통째로 가져온다 — 새 엔티티를 여기에 또 적을 필요가 없다.
 */
export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL || 'postgres://app:app@localhost:5434/core',
  entities: Object.values(entities),
  migrations: ['apps/core/src/migrations/[0-9]*.ts'], // 타임스탬프 파일만 (배럴 index.ts 제외)
});
