import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * ── 외래키 추가 ───────────────────────────────────────────────────────────
 * 초판 스키마엔 외래키가 **0개**였다. 엔티티를 `@ManyToOne` 없이 uuid 컬럼으로만
 * 잡았기 때문인데, 그 결과 부모를 지워도 자식이 그대로 남았다(실제로 재현했다):
 *   기술인 삭제 → 제출서류 남음 / VOC 삭제 → 코멘트 남음 / 분류 삭제 → 진단의 classId 고아
 *
 * 앱이 정리하도록 짜는 방법도 있지만, **앱이 잊어버리는 건 이미 증명됐다.**
 * DB가 막는 쪽이 확실하다.
 *
 * 삭제 규칙을 세 가지로 나눴다 — 무엇이 사라져야 하고 무엇이 남아야 하는가:
 *
 *  CASCADE   부모 없이는 의미가 없는 것. 제출서류·VOC 코멘트·평가표 항목·진단 이력.
 *            부모가 사라지면 함께 사라져야 한다.
 *
 *  RESTRICT  지워지면 안 되는 것. 진단이 참조하는 현장·업체·기술인·평가표 항목.
 *            **안전관리 기록은 대상을 잃으면 안 된다** — 서비스가 이미 "이력이 있으면
 *            비활성화만" 하도록 막고 있고, 이건 그 규칙의 DB쪽 이중 잠금이다.
 *
 *  SET NULL  없어도 되는 부가 정보. 진단의 라인, 공지의 현장.
 *            라인이 없어졌다고 진단까지 지울 이유는 없다.
 *
 * ⚠️ 이 마이그레이션은 **기존 고아 레코드를 먼저 정리**한다. 안 그러면 제약 추가가
 * 실패해서 컨테이너가 부팅되지 않는다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export class ForeignKeys1785300000000 implements MigrationInterface {
  name = 'ForeignKeys1785300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── 0) 기존 고아 정리 (제약을 걸 수 있는 상태로 만든다) ──
    await queryRunner.query(`
      DELETE FROM engineer_documents d
       WHERE NOT EXISTS (SELECT 1 FROM engineers e WHERE e.id = d."engineerId")`);
    await queryRunner.query(`
      DELETE FROM voc_comments c
       WHERE NOT EXISTS (SELECT 1 FROM vocs v WHERE v.id = c."vocId")`);
    await queryRunner.query(`
      DELETE FROM evaluation_items i
       WHERE NOT EXISTS (SELECT 1 FROM evaluation_classes c WHERE c.id = i."classId")`);
    await queryRunner.query(`
      DELETE FROM diagnostic_histories h
       WHERE NOT EXISTS (SELECT 1 FROM diagnostics d WHERE d.id = h."diagnosticId")`);
    await queryRunner.query(`
      DELETE FROM site_lines l
       WHERE NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = l."siteId")`);
    await queryRunner.query(`
      DELETE FROM site_required_docs r
       WHERE NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = r."siteId")`);
    await queryRunner.query(`
      DELETE FROM site_contractors sc
       WHERE NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = sc."siteId")
          OR NOT EXISTS (SELECT 1 FROM contractors c WHERE c.id = sc."contractorId")`);
    await queryRunner.query(`
      DELETE FROM evaluation_classes c
       WHERE NOT EXISTS (SELECT 1 FROM evaluations e WHERE e.id = c."evaluationId")`);

    // 참조 대상이 사라진 진단은 지우지 않는다 — 기록이다. 대신 끊어진 참조만 NULL로 만든다.
    // (교차 테넌트로 잘못 들어간 과거 데이터가 여기 걸린다)
    for (const [col, table] of [
      ['siteId', 'sites'],
      ['contractorId', 'contractors'],
      ['aboveContractorId', 'contractors'],
      ['engineerId', 'engineers'],
      ['lineId', 'site_lines'],
      ['classId', 'evaluation_classes'],
      ['itemId', 'evaluation_items'],
      ['evaluationId', 'evaluations'],
    ] as const) {
      // siteId는 NOT NULL이라 NULL로 못 만든다 → 그런 진단은 지운다(가리킬 현장이 없는 기록은 쓸모가 없다)
      if (col === 'siteId') {
        await queryRunner.query(`
          DELETE FROM diagnostics d
           WHERE NOT EXISTS (SELECT 1 FROM ${table} t WHERE t.id = d."siteId")`);
        continue;
      }
      await queryRunner.query(`
        UPDATE diagnostics d SET "${col}" = NULL
         WHERE d."${col}" IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM ${table} t WHERE t.id = d."${col}")`);
    }

    for (const [table, col, ref] of [
      ['engineers', 'siteId', 'sites'],
      ['engineers', 'contractorId', 'contractors'],
      ['sites', 'aboveContractorId', 'contractors'],
      ['sites', 'evaluationPlusId', 'evaluations'],
      ['sites', 'evaluationMinusId', 'evaluations'],
      ['machines', 'contractorId', 'contractors'],
      ['notices', 'siteId', 'sites'],
      ['references', 'siteId', 'sites'],
      ['references', 'lineId', 'site_lines'],
      ['vocs', 'siteId', 'sites'],
      ['engineer_documents', 'requiredDocId', 'site_required_docs'],
    ] as const) {
      await queryRunner.query(`
        UPDATE "${table}" t SET "${col}" = NULL
         WHERE t."${col}" IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM ${ref} r WHERE r.id = t."${col}")`);
    }

    await queryRunner.query(`
      DELETE FROM machines m WHERE NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = m."siteId")`);
    await queryRunner.query(`
      DELETE FROM attendances a WHERE NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = a."siteId")`);
    await queryRunner.query(`
      DELETE FROM committee_meetings c WHERE NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = c."siteId")`);
    await queryRunner.query(`
      DELETE FROM health_records h WHERE NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = h."siteId")`);

    // ── 1) CASCADE — 부모 없이는 의미가 없는 것 ──
    await this.fk(queryRunner, 'evaluation_classes', 'evaluationId', 'evaluations', 'CASCADE');
    await this.fk(queryRunner, 'evaluation_items', 'evaluationId', 'evaluations', 'CASCADE');
    await this.fk(queryRunner, 'evaluation_items', 'classId', 'evaluation_classes', 'CASCADE');
    await this.fk(queryRunner, 'site_lines', 'siteId', 'sites', 'CASCADE');
    await this.fk(queryRunner, 'site_required_docs', 'siteId', 'sites', 'CASCADE');
    await this.fk(queryRunner, 'site_contractors', 'siteId', 'sites', 'CASCADE');
    await this.fk(queryRunner, 'site_contractors', 'contractorId', 'contractors', 'CASCADE');
    await this.fk(queryRunner, 'engineer_documents', 'engineerId', 'engineers', 'CASCADE');
    await this.fk(queryRunner, 'voc_comments', 'vocId', 'vocs', 'CASCADE');
    await this.fk(queryRunner, 'diagnostic_histories', 'diagnosticId', 'diagnostics', 'CASCADE');

    // ── 2) RESTRICT — 진단이 참조하면 못 지운다 (안전관리 기록 보호) ──
    await this.fk(queryRunner, 'diagnostics', 'siteId', 'sites', 'RESTRICT');
    await this.fk(queryRunner, 'diagnostics', 'contractorId', 'contractors', 'RESTRICT');
    await this.fk(queryRunner, 'diagnostics', 'aboveContractorId', 'contractors', 'RESTRICT');
    await this.fk(queryRunner, 'diagnostics', 'engineerId', 'engineers', 'RESTRICT');
    await this.fk(queryRunner, 'diagnostics', 'evaluationId', 'evaluations', 'RESTRICT');
    await this.fk(queryRunner, 'diagnostics', 'classId', 'evaluation_classes', 'RESTRICT');
    await this.fk(queryRunner, 'diagnostics', 'itemId', 'evaluation_items', 'RESTRICT');

    // ── 3) SET NULL — 없어도 되는 부가 정보 ──
    await this.fk(queryRunner, 'diagnostics', 'lineId', 'site_lines', 'SET NULL');
    await this.fk(queryRunner, 'engineers', 'siteId', 'sites', 'SET NULL');
    await this.fk(queryRunner, 'engineers', 'contractorId', 'contractors', 'SET NULL');
    await this.fk(queryRunner, 'engineer_documents', 'requiredDocId', 'site_required_docs', 'SET NULL');
    await this.fk(queryRunner, 'sites', 'aboveContractorId', 'contractors', 'SET NULL');
    await this.fk(queryRunner, 'sites', 'evaluationPlusId', 'evaluations', 'SET NULL');
    await this.fk(queryRunner, 'sites', 'evaluationMinusId', 'evaluations', 'SET NULL');
    await this.fk(queryRunner, 'notices', 'siteId', 'sites', 'SET NULL');
    await this.fk(queryRunner, 'references', 'siteId', 'sites', 'SET NULL');
    await this.fk(queryRunner, 'references', 'lineId', 'site_lines', 'SET NULL');
    await this.fk(queryRunner, 'vocs', 'siteId', 'sites', 'SET NULL');

    // 현장에 딸린 활동 — 현장을 지우면 함께 (현장 삭제 자체를 서비스가 막고 있다)
    await this.fk(queryRunner, 'machines', 'siteId', 'sites', 'CASCADE');
    await this.fk(queryRunner, 'machines', 'contractorId', 'contractors', 'SET NULL');
    await this.fk(queryRunner, 'attendances', 'siteId', 'sites', 'CASCADE');
    await this.fk(queryRunner, 'committee_meetings', 'siteId', 'sites', 'CASCADE');
    await this.fk(queryRunner, 'health_records', 'siteId', 'sites', 'CASCADE');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: { conname: string; table_name: string }[] = await queryRunner.query(`
      SELECT c.conname, t.relname AS table_name
        FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
       WHERE c.contype = 'f' AND c.conname LIKE 'fk_%'`);
    for (const r of rows) {
      await queryRunner.query(`ALTER TABLE "${r.table_name}" DROP CONSTRAINT "${r.conname}"`);
    }
  }

  /** 이름을 직접 정한다 — 자동 생성 해시 이름은 down에서 찾기가 어렵다. */
  private async fk(
    q: QueryRunner,
    table: string,
    column: string,
    ref: string,
    onDelete: 'CASCADE' | 'RESTRICT' | 'SET NULL',
  ) {
    const name = `fk_${table}_${column}`.toLowerCase();
    await q.query(`
      ALTER TABLE "${table}"
        ADD CONSTRAINT "${name}" FOREIGN KEY ("${column}")
        REFERENCES "${ref}"(id) ON DELETE ${onDelete}`);
  }
}
