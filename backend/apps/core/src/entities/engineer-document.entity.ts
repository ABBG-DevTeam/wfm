import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';

/**
 * 기술인이 실제로 제출한 서류 한 건.
 *
 * `SiteRequiredDoc`(현장이 요구하는 것)과 짝을 이룬다:
 *   요구 목록에 있는데 여기 없다 → 🔴 미제출
 *   여기 있는데 expiresAt이 지났다 → 🔴 만료
 *   만료가 renewalWindowDays 안으로 들어왔다 → 🟡 갱신준비
 *   전부 통과 → 🟢 정상
 *
 * `requiredDocId`를 들고 있는 이유: 현장의 필수서류 정의가 바뀌어도(이름 변경 등)
 * 어느 요구항목을 충족하는 서류인지 추적할 수 있어야 한다. 요구항목이 삭제되면
 * 이 서류는 남되 판정에서 빠진다.
 */
@Entity('engineer_documents')
@Index(['tenantId', 'engineerId'])
@Index(['tenantId', 'expiresAt'])
export class EngineerDocument extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  engineerId: string;

  /** 어느 필수서류 항목을 충족하는가 (현장 정의 참조) */
  @Column({ type: 'uuid', nullable: true })
  requiredDocId: string | null;

  /** 서류명 — 요구항목이 지워져도 무엇이었는지 남도록 복사해 둔다 */
  @Column()
  docName: string;

  /** 발급일 */
  @Column({ type: 'date', nullable: true })
  issuedAt: string | null;

  /**
   * 만료일 — 발급일 + 유효기간으로 계산해 저장한다.
   * 저장해 두는 이유: 조회할 때마다 계산하면 인덱스를 못 태워서
   * "만료 임박자 전원" 같은 질의가 전체 스캔이 된다.
   * null이면 만료 없음(원본 서류).
   */
  @Column({ type: 'date', nullable: true })
  expiresAt: string | null;

  @Column({ type: 'varchar', nullable: true })
  objectKey: string | null;

  @Column({ type: 'varchar', nullable: true })
  fileName: string | null;

  @Column({ type: 'varchar', nullable: true })
  note: string | null;
}
