import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import type { AttachmentOwnerType } from '@app/contracts';

/**
 * 첨부파일 — 점검 사진, 아차사고 현장 사진, 안전서류(작업허가서·위험성평가표) 등.
 *
 * **다형(polymorphic) 연결**을 쓴다: `ownerType` + `ownerId`.
 * 점검·지적사항·아차사고·교육·현장 어디에나 붙을 수 있고, 붙일 곳이 늘어도
 * 테이블을 새로 만들지 않는다. 대신 FK를 걸 수 없으므로 **삭제 시 정리 책임은 앱에 있다**
 * (부모를 지울 때 attachments도 함께 지우도록 서비스가 처리한다).
 *
 * 파일 바이트는 여기 없다 — S3 objectKey만 들고 있고 실제 전송은 presigned URL로 한다.
 */
@Entity('attachments')
@Index(['tenantId', 'ownerType', 'ownerId'])
export class Attachment extends TenantBaseEntity {
  /** 붙는 대상 종류 (inspection · finding · near_miss · education · site) */
  @Column({ type: 'varchar' })
  ownerType: AttachmentOwnerType;

  /** 붙는 대상 id */
  @Column({ type: 'uuid' })
  ownerId: string;

  /** S3 오브젝트 키 — 서버가 발급한 값만 저장한다(클라이언트가 정하면 남의 파일을 가리킬 수 있다). */
  @Column()
  objectKey: string;

  /** 원본 파일명 — 다운로드 시 사용자에게 보여줄 이름 */
  @Column()
  fileName: string;

  @Column({ type: 'varchar', nullable: true })
  contentType: string | null;

  /** 바이트 크기 (클라이언트 신고값 — 정확도가 필요하면 HeadObject로 검증) */
  @Column({ type: 'bigint', nullable: true })
  fileSize: string | null;

  /** 사진 설명·촬영 위치 등 */
  @Column({ type: 'varchar', nullable: true })
  caption: string | null;
}
