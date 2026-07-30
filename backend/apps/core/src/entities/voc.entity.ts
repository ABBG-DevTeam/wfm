import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import type { VocCategory, VocStatus } from '@app/contracts';

/**
 * VOC — 현장에서 올라오는 건의·문의·시스템 오류 신고.
 * "3층 개구부 안전난간 요청" 같은 것들. 안전 개선 요청이 여기로 들어온다.
 *
 * 등록자 정보를 id가 아니라 **이름·소속 문자열로도** 들고 있는 이유:
 * 계정 없이 올라오는 건이 있고(현장 QR 등), 사람이 퇴사해도 누가 올린 건인지 남아야 한다.
 */
@Entity('vocs')
@Index(['tenantId', 'status'])
@Index(['tenantId', 'category'])
export class Voc extends TenantBaseEntity {
  @Column({ type: 'varchar', default: 'new' })
  status: VocStatus;

  @Column({ type: 'varchar' })
  category: VocCategory;

  @Column()
  subject: string;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Column({ type: 'uuid', nullable: true })
  siteId: string | null;

  /** 작성자명 (표시용 스냅샷) */
  @Column({ type: 'varchar', nullable: true })
  writerName: string | null;

  /** 작성자 소속 (표시용 스냅샷) */
  @Column({ type: 'varchar', nullable: true })
  writerAffiliation: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;
}
