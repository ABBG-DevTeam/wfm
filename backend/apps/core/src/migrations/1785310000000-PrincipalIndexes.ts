import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 계정 → 소속 조회용 인덱스.
 *
 * `PrincipalService.resolve`가 **모든 대시보드 요청마다** `contractors.userId`와
 * `engineers.userId`를 찾는다. 인덱스가 없으면 두 테이블을 매번 전체 스캔한다.
 *
 * 부분 인덱스(`WHERE ... IS NOT NULL`)를 쓴다 — 계정이 연결된 행은 소수라
 * NULL까지 담으면 인덱스만 커지고 얻는 게 없다.
 */
export class PrincipalIndexes1785310000000 implements MigrationInterface {
  name = 'PrincipalIndexes1785310000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE INDEX IF NOT EXISTS "idx_contractors_user"
                     ON contractors ("tenantId", "userId") WHERE "userId" IS NOT NULL`);
    await q.query(`CREATE INDEX IF NOT EXISTS "idx_engineers_user"
                     ON engineers ("tenantId", "userId") WHERE "userId" IS NOT NULL`);
    // 하수급사의 투입 현장 조회 (site_contractors → siteId)
    await q.query(`CREATE INDEX IF NOT EXISTS "idx_site_contractors_contractor"
                     ON site_contractors ("tenantId", "contractorId")`);
    // 원도급사의 수행 현장 조회
    await q.query(`CREATE INDEX IF NOT EXISTS "idx_sites_above"
                     ON sites ("tenantId", "aboveContractorId") WHERE "aboveContractorId" IS NOT NULL`);
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const n of [
      'idx_contractors_user',
      'idx_engineers_user',
      'idx_site_contractors_contractor',
      'idx_sites_above',
    ]) {
      await q.query(`DROP INDEX IF EXISTS "${n}"`);
    }
  }
}
