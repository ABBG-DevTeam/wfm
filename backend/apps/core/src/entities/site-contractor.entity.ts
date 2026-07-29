import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';

/**
 * 업체 ↔ 현장 투입 관계 (N:M).
 *
 * 한 하수급사가 여러 현장에 들어가고, 한 현장에 여러 하수급사가 들어간다.
 * 컨텍스트바에서 현장을 고르면 이 표로 업체 목록이 좁혀진다.
 *
 * 계약기간을 들고 있는 이유: 철수한 업체를 목록에서 지우면 과거 진단 이력이 고아가 된다.
 * 관계를 남기고 `endDate`로 끝난 것만 표시한다.
 */
@Entity('site_contractors')
@Index(['tenantId', 'siteId', 'contractorId'], { unique: true })
export class SiteContractor extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  siteId: string;

  @Column({ type: 'uuid' })
  contractorId: string;

  @Column({ type: 'date', nullable: true })
  startDate: string | null;

  /** 철수일 — 있으면 현재 투입 중이 아니다 */
  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  /** 담당 공정 */
  @Column({ type: 'varchar', nullable: true })
  scope: string | null;
}
