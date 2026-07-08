import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import type { ApprovalStatus } from '@app/contracts';

/**
 * 진단의 승인 이력.
 *
 * 감점은 사람의 평가와 업체 순위에 직접 영향을 준다. "누가 언제 왜 반려했는가"를
 * 남기지 않으면 이의제기가 들어왔을 때 대답할 근거가 없다. 진단 본문의 `approval`은
 * **현재 상태**만 들고, 여기가 **거쳐온 경로**를 들고 있다.
 *
 * 반려에는 사유를 강제한다(서비스에서 검증) — 사유 없는 반려는 분쟁을 만든다.
 */
@Entity('diagnostic_histories')
@Index(['tenantId', 'diagnosticId', 'createdAt'])
export class DiagnosticHistory extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  diagnosticId: string;

  /** 이 시점에 어떤 상태로 바뀌었는가 */
  @Column({ type: 'varchar' })
  status: ApprovalStatus;

  /** 직전 상태 — 되돌리기·감사 추적용 */
  @Column({ type: 'varchar', nullable: true })
  previousStatus: ApprovalStatus | null;

  /** 반려 사유 등. 반려는 필수. */
  @Column({ type: 'text', nullable: true })
  reason: string | null;
}
