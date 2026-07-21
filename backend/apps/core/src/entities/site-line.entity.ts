import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';

/**
 * 현장의 **라인(공구·동)** — M14 · M16 · P&T5 같은 구획.
 * 진단 등록 2단계에서 고르고, 자료실·진단 목록의 필터가 된다.
 *
 * 별도 테이블인 이유: 라인은 현장마다 다르고 공사 중에 늘어난다.
 * 현장 컬럼에 문자열로 박아 두면 오타 하나로 필터가 갈라진다("M14" vs "m14").
 */
@Entity('site_lines')
@Index(['tenantId', 'siteId', 'sortOrder'])
export class SiteLine extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  siteId: string;

  @Column()
  name: string;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @Column({ default: true })
  active: boolean;
}
