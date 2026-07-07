import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import { decimalColumn } from './numeric.transformer';
import type { ApprovalStatus, EvlStatus } from '@app/contracts';

/**
 * ── 진단 — 이 시스템의 심장 ───────────────────────────────────────────────
 * 현장에서 발견한 우수활동(가점)·불합리(감점) 한 건. 모든 점수·순위·등급이 여기서 나온다.
 *
 * **구분(evlStatus) 4종이 대상을 가른다:**
 *   IND_* (개인) → engineerId 필수, 그 사람의 점수에 쌓인다
 *   COM_* (업체) → contractorId만, 업체 점수에 쌓인다
 * 그래서 둘 다 nullable이고, 서비스가 구분에 맞는 쪽을 강제한다(DB 제약으로는 표현이 어렵다).
 *
 * **점수는 사람이 입력하지 않는다.** 항목 배점(EvaluationItem.point) × 건수로 계산해
 * `totalScore`에 굳힌다. 스냅샷으로 굳히는 이유: 평가표의 배점을 나중에 고쳐도
 * 이미 확정된 과거 진단의 점수가 바뀌면 안 된다(지난 분기 순위가 소급 변동한다).
 * 같은 이유로 `point`(당시 배점)도 함께 복사해 둔다.
 *
 * **집계에 잡히는 건 approved·confirmed뿐이다.** 대기·반려 건이 순위에 섞이면
 * 이의제기 중인 감점이 이미 반영돼 버린다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Entity('diagnostics')
@Index(['tenantId', 'siteId', 'detectedAt'])
@Index(['tenantId', 'evlStatus', 'approval'])
@Index(['tenantId', 'contractorId'])
@Index(['tenantId', 'engineerId'])
@Index(['tenantId', 'year', 'quarter'])
export class Diagnostic extends TenantBaseEntity {
  /** 개인/업체 × 가점/감점 4종 */
  @Column({ type: 'varchar' })
  evlStatus: EvlStatus;

  // ── 어디서 ──
  @Column({ type: 'uuid' })
  siteId: string;

  @Column({ type: 'uuid', nullable: true })
  lineId: string | null;

  /** 원도급사 — 진단 등록 1단계에서 고른 값 */
  @Column({ type: 'uuid', nullable: true })
  aboveContractorId: string | null;

  // ── 누구에게 ──
  /** 대상 하수급사 (업체 진단이든 개인 진단이든 소속은 항상 남긴다) */
  @Column({ type: 'uuid', nullable: true })
  contractorId: string | null;

  /** 대상 기술인 — 개인 진단(IND_*)에서만 채워진다 */
  @Column({ type: 'uuid', nullable: true })
  engineerId: string | null;

  // ── 무엇을 (평가표 참조 + 당시 값 스냅샷) ──
  @Column({ type: 'uuid', nullable: true })
  evaluationId: string | null;

  @Column({ type: 'uuid', nullable: true })
  classId: string | null;

  @Column({ type: 'uuid', nullable: true })
  itemId: string | null;

  /** 분류명 스냅샷 — 평가표가 바뀌어도 이 진단이 무엇이었는지 남는다 */
  @Column({ type: 'varchar', nullable: true })
  className: string | null;

  /** 항목명 스냅샷 */
  @Column({ type: 'varchar', nullable: true })
  itemName: string | null;

  /** 당시 배점 (소수 0.1~0.25) */
  @Column(decimalColumn(5, 2))
  point: number;

  @Column({ type: 'int', default: 1 })
  caseCount: number;

  /** = point × caseCount. 읽기 전용 파생값이지만 굳혀서 저장한다. */
  @Column(decimalColumn(7, 2))
  totalScore: number;

  // ── 언제·상황 ──
  @Column({ type: 'timestamptz' })
  detectedAt: Date;

  /** 집계 단위 — detectedAt에서 파생하되 굳혀 둔다(분기 경계 질의를 인덱스로 태우려고) */
  @Column({ type: 'int' })
  year: number;

  @Column({ type: 'int' })
  quarter: number;

  @Column({ type: 'varchar', nullable: true })
  place: string | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  // ── 승인 ──
  @Column({ type: 'varchar', default: 'pending' })
  approval: ApprovalStatus;

  @Column({ type: 'timestamptz', nullable: true })
  approvedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  approvedBy: string | null;
}
