import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';

/**
 * ── 현장 ──────────────────────────────────────────────────────────────────
 * 이 시스템의 **설정 허브**다. 단순 마스터가 아니라 두 가지를 여기서 정한다:
 *
 *  1) **진단표 배정** — 이 현장의 가점/감점 진단이 어느 평가표를 쓰는지
 *     (`evaluationPlusId` / `evaluationMinusId`). 진단 등록의 분류·항목 선택지가 여기서 갈린다.
 *  2) **직무별 필수서류** — SiteRequiredDoc. 기술인 서류상태(🔴🟡🟢) 판정의 기준이 된다.
 *
 * 그래서 현장 하나를 잘못 설정하면 그 현장의 점수와 서류 신호등이 통째로 어긋난다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Entity('sites')
@Index(['tenantId', 'code'], { unique: true })
export class Site extends TenantBaseEntity {
  /** 현장 코드 — 조직 안에서 유일 */
  @Column()
  code: string;

  @Column()
  name: string;

  @Column({ type: 'date' })
  startDate: string;

  /** 종료일 — 진행 중인 현장은 비어 있다 */
  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  /** 발주처 (예: SK하이닉스) */
  @Column({ type: 'varchar', nullable: true })
  orderer: string | null;

  /** 이 현장을 수행하는 원도급사 */
  @Index()
  @Column({ type: 'uuid', nullable: true })
  aboveContractorId: string | null;

  /** 배정된 가점 진단표 */
  @Column({ type: 'uuid', nullable: true })
  evaluationPlusId: string | null;

  /** 배정된 감점 진단표 */
  @Column({ type: 'uuid', nullable: true })
  evaluationMinusId: string | null;

  @Column({ type: 'varchar', nullable: true })
  overview: string | null;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Column({ type: 'varchar', nullable: true })
  zipcode: string | null;

  @Column({ type: 'varchar', nullable: true })
  addr1: string | null;

  @Column({ type: 'varchar', nullable: true })
  addr2: string | null;

  /** 건설기계 투입 목표 대수 — 대시보드 "목표 30대 / 현재 28대"의 분모 */
  @Column({ type: 'int', default: 0 })
  machineTarget: number;

  /** 무재해 목표 일수 — 대시보드 게이지의 분모 */
  @Column({ type: 'int', default: 365 })
  noAccidentTarget: number;

  /** 무재해 기산일. 사고가 나면 이 날짜를 리셋한다 → 현재 무재해 일수는 여기서 파생. */
  @Column({ type: 'date', nullable: true })
  noAccidentSince: string | null;

  @Column({ default: true })
  active: boolean;
}
