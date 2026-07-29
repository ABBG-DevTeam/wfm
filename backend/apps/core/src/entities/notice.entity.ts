import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import type { NoticeTarget } from '@app/contracts';

/**
 * 공지사항 — 하수급사용 / 기술인용 두 갈래.
 * 대상이 다르면 읽는 사람도 권한도 다르므로 `target`으로 가른다.
 *
 * `pinned`(상단고정)는 정렬에만 쓴다: pinned DESC, writtenAt DESC.
 * 대시보드 "실시간 공지"가 이 순서로 상위 5건을 가져간다.
 */
@Entity('notices')
@Index(['tenantId', 'target', 'pinned', 'writtenAt'])
export class Notice extends TenantBaseEntity {
  @Column({ type: 'varchar' })
  target: NoticeTarget;

  @Column()
  subject: string;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  /** 특정 현장 공지면 현장 id, 전사 공지면 null */
  @Column({ type: 'uuid', nullable: true })
  siteId: string | null;

  @Column({ default: false })
  pinned: boolean;

  @Column({ type: 'date' })
  writtenAt: string;

  @Column({ type: 'int', default: 0 })
  viewCount: number;
}
