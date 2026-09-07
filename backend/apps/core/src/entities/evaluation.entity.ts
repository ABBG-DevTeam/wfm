import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import type { PointType } from '@app/contracts';

/**
 * ── 평가표 (= 진단 항목 마스터) ────────────────────────────────────────────
 * "안전보건 가점활동", "안전보건 감점지표" 같은 표 한 장.
 * 현장마다 **가점표 1개 + 감점표 1개**를 배정받고(`site.evaluationPlusId/MinusId`),
 * 진단 등록의 분류·항목 선택지가 그 표에서 나온다.
 *
 * 표 → 분류(EvaluationClass) → 항목(EvaluationItem) 3단이다.
 * 원본 평가표 상세는 40행짜리 편집 화면이라 `itemCount`로 정원을 들고 있는다
 * (빈 행을 미리 깔아 두고 채우는 방식).
 * ─────────────────────────────────────────────────────────────────────────
 */
@Entity('evaluations')
@Index(['tenantId', 'pointType'])
export class Evaluation extends TenantBaseEntity {
  @Column()
  name: string;

  /** 가점표 / 감점표 — 이 표에서 나온 점수의 부호를 결정한다 */
  @Column({ type: 'varchar' })
  pointType: PointType;

  /** 문항 정원 (원본은 40) — 화면이 이 수만큼 빈 행을 깐다 */
  @Column({ type: 'int', default: 40 })
  itemCount: number;

  @Column({ type: 'varchar', nullable: true })
  description: string | null;

  @Column({ default: true })
  active: boolean;
}
