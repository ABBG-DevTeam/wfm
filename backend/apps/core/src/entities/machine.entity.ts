import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import type { MachineStatus, MachineType } from '@app/contracts';

/**
 * ── 건설기계 (⚠️ 추정 구현) ───────────────────────────────────────────────
 * **원본 등록 화면을 확보하지 못했다.** `/admin/machine/insert|update`가 하수급사 권한
 * 전용이라 관리자 세션으로는 302로 막힌다. 아래는 대시보드에서 역설계한 추정이다.
 *
 * 원본 대시보드에서 **확인된** 것 (이건 추정이 아니다):
 *   · "건설기계 투입 현황" 레이더의 축 = 장비 종류        → `type`
 *   · "하수급사 별 총 투입 장비 · N개사"                 → `contractorId`
 *   · "목표 30대 / 현재 28대 (93%)"                     → `site.machineTarget`
 *
 * 통상 요건으로 **추가한** 것 (원본 확인 필요):
 *   · 장비번호·규격·운전자·투입기간·상태
 *   · `inspectionDue` — 건설기계 정기검사는 법정 요건이고, 만료 장비의 현장 투입은
 *     기술인 서류상태와 같은 성격의 통제 지점이다. 원본에 없으면 빼면 된다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Entity('machines')
@Index(['tenantId', 'siteId'])
@Index(['tenantId', 'contractorId'])
export class Machine extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  siteId: string;

  /** 보유·투입 하수급사 */
  @Column({ type: 'uuid', nullable: true })
  contractorId: string | null;

  @Column({ type: 'varchar' })
  type: MachineType;

  /** 규격·모델명 */
  @Column({ type: 'varchar', nullable: true })
  model: string | null;

  /** 장비번호 (차량번호) */
  @Column({ type: 'varchar', nullable: true })
  plateNo: string | null;

  @Column({ type: 'varchar', nullable: true })
  driver: string | null;

  /** 정기검사 만료일 — 지났으면 투입 불가로 봐야 한다 */
  @Column({ type: 'date', nullable: true })
  inspectionDue: string | null;

  @Column({ type: 'date', nullable: true })
  startDate: string | null;

  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  @Column({ type: 'varchar', default: 'operating' })
  status: MachineStatus;
}
