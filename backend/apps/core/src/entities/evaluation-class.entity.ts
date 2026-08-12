import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';

/**
 * 평가표의 **분류** — 진단 등록 3단계(`GET /diagnostics/lookup/classes`)에서 고르는 값.
 *
 * 가점표는 분류가 코드로 고정돼 있고(EVALUATION_CLASSES: 손들기·작업중지권·위험성평가…),
 * 감점표는 현장 사정에 따라 자유롭게 등록한다(추락·개구부, 보호구, 화기·전기, 정리정돈…).
 * 그래서 `code`는 nullable이다 — 코드가 있으면 다국어 라벨을 쓰고, 없으면 `name`을 그대로 쓴다.
 */
@Entity('evaluation_classes')
@Index(['tenantId', 'evaluationId', 'sortOrder'])
export class EvaluationClass extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  evaluationId: string;

  /** EVALUATION_CLASSES 코드 (가점표만). 없으면 name을 그대로 표시한다. */
  @Column({ type: 'varchar', nullable: true })
  code: string | null;

  @Column()
  name: string;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;
}
