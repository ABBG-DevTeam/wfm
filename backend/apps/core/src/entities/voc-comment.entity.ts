import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';

/**
 * VOC 처리 코멘트 — 담당자의 답변·진행상황.
 * 상세 화면이 시간순 스레드로 보여준다. 상태 변경(접수→종료)도 코멘트와 함께 남긴다.
 */
@Entity('voc_comments')
@Index(['tenantId', 'vocId', 'createdAt'])
export class VocComment extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  vocId: string;

  @Column({ type: 'text' })
  body: string;

  /** 작성자명 스냅샷 */
  @Column({ type: 'varchar', nullable: true })
  authorName: string | null;

  /** 이 코멘트와 함께 상태가 바뀌었다면 그 값 */
  @Column({ type: 'varchar', nullable: true })
  statusChangedTo: string | null;
}
