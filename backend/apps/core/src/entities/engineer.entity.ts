import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import { decimalColumn } from './numeric.transformer';
import type {
  DocStatus,
  Duty,
  Nationality,
  Position,
  SafetyGrade,
  VisaStatus,
  WorkStatus,
} from '@app/contracts';

/**
 * ── 기술인 — 현장에서 실제로 일하는 사람 ──────────────────────────────────
 * 이 제품의 관리 대상 1순위다. 개인 진단(IND_PLUS/IND_MINUS)의 대상이고,
 * 서류 신호등의 주체이며, 출역·순위 집계의 단위다.
 *
 * 외국인 비중이 높은 도메인이라 `nameEn`·`nationality`·`visa`가 1급 필드다
 * (원본 검색 조건에 "영문이름"과 "체류자격"이 따로 있다).
 *
 * ⚠️ `docStatus`는 **파생 캐시**다. 진실은 EngineerDocument의 만료일이고,
 * 목록·대시보드가 매번 서류를 조인해 계산하면 느려서 여기 써 둔다.
 * 서류가 바뀔 때 반드시 다시 계산한다(EngineersService.recalcDocStatus).
 * ─────────────────────────────────────────────────────────────────────────
 */
@Entity('engineers')
@Index(['tenantId', 'siteId'])
@Index(['tenantId', 'contractorId'])
@Index(['tenantId', 'docStatus'])
export class Engineer extends TenantBaseEntity {
  // ── 신원 ──
  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  nameEn: string | null;

  @Column({ type: 'varchar', default: 'domestic' })
  nationality: Nationality;

  /** 체류자격 — 외국인만. 내국인은 null. */
  @Column({ type: 'varchar', nullable: true })
  visa: VisaStatus | null;

  @Column({ type: 'varchar', nullable: true })
  gender: string | null;

  @Column({ type: 'date', nullable: true })
  birthDate: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  /** 혈액형 — 응급 상황 대응용으로 원본이 받는다 (RH+/-, ABO) */
  @Column({ type: 'varchar', nullable: true })
  bloodRh: string | null;

  @Column({ type: 'varchar', nullable: true })
  bloodType: string | null;

  // ── 소속·배치 ──
  /** 소속 하수급사 */
  @Column({ type: 'uuid', nullable: true })
  contractorId: string | null;

  /** 투입 현장 */
  @Column({ type: 'uuid', nullable: true })
  siteId: string | null;

  @Column({ type: 'varchar', default: 'etc' })
  position: Position;

  /** 안전 직무 — **필수서류 판정의 키** */
  @Column({ type: 'varchar', default: 'etc' })
  duty: Duty;

  @Column({ type: 'date', nullable: true })
  startDate: string | null;

  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  @Column({ type: 'varchar', default: 'active' })
  workStatus: WorkStatus;

  // ── 계정 ──
  @Column({ type: 'varchar', nullable: true })
  loginId: string | null;

  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  // ── 주소 ──
  @Column({ type: 'varchar', nullable: true })
  zipcode: string | null;

  @Column({ type: 'varchar', nullable: true })
  addr1: string | null;

  @Column({ type: 'varchar', nullable: true })
  addr2: string | null;

  // ── 보건 ──
  /** 면담 상태 (원본 interviewStatus) */
  @Column({ type: 'varchar', nullable: true })
  interviewStatus: string | null;

  /** 건강 상태 — 보건관리 위젯의 '집중관리' 대상 판별 */
  @Column({ type: 'varchar', nullable: true })
  healthStatus: string | null;

  // ── 파생 캐시 ──
  /** 서류 신호등 — EngineerDocument에서 계산한 값 */
  @Column({ type: 'varchar', default: 'action' })
  docStatus: DocStatus;

  @Column(decimalColumn(6, 2))
  safetyScore: number;

  @Column({ type: 'varchar', nullable: true })
  safetyGrade: SafetyGrade | null;

  @Column({ type: 'varchar', nullable: true })
  photoKey: string | null;
}
