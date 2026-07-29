import { MigrationInterface, QueryRunner } from 'typeorm';

/** 로그인 이력 테이블. 접속이력 화면의 원본. */
export class LoginHistory1785400000000 implements MigrationInterface {
  name = 'LoginHistory1785400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(
      `CREATE TABLE "login_history" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "orgId" character varying NOT NULL, "userId" uuid NOT NULL, "email" character varying NOT NULL, "ip" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_login_history" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_login_history_org_created" ON "login_history" ("orgId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_login_history_org_created"`);
    await queryRunner.query(`DROP TABLE "login_history"`);
  }
}
