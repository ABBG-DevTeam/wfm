import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';

/**
 * 자료실 — 안전작업 절차서·수칙 같은 문서 게시판.
 *
 * 공지(Notice)와 테이블을 나눈 이유: 자료실은 **현장·라인으로 필터**되고
 * 첨부파일이 본문이다. 공지는 대상(하수급사/기술인)으로 갈리고 본문이 중심이다.
 * 한 테이블에 합치면 양쪽 다 안 쓰는 nullable 컬럼이 절반씩 생긴다.
 */
@Entity('references')
@Index(['tenantId', 'siteId', 'writtenAt'])
export class Reference extends TenantBaseEntity {
  @Column({ type: 'uuid', nullable: true })
  siteId: string | null;

  @Column({ type: 'uuid', nullable: true })
  lineId: string | null;

  @Column()
  subject: string;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Column({ type: 'date' })
  writtenAt: string;

  @Column({ type: 'int', default: 0 })
  downloadCount: number;
}
