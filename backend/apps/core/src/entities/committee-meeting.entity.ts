import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import { decimalColumn } from './numeric.transformer';

/**
 * 산업안전보건위원회 — **분기별 1행**.
 * 산업안전보건법상 분기마다 열어야 하는 노사 협의체다. 대시보드는 분기별
 * 참석률·의결건수·처리건수 3지표를 보여준다.
 *
 * `processed <= resolutions`는 서비스에서 검증한다 — 처리가 의결보다 많으면
 * 입력 실수이고, 그대로 두면 처리율이 100%를 넘는 그래프가 나온다.
 */
@Entity('committee_meetings')
@Index(['tenantId', 'siteId', 'year', 'quarter'], { unique: true })
export class CommitteeMeeting extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  siteId: string;

  @Column({ type: 'int' })
  year: number;

  @Column({ type: 'int' })
  quarter: number;

  @Column({ type: 'date', nullable: true })
  heldAt: string | null;

  /** 참석률 % (소수 한 자리까지 나온다) */
  @Column(decimalColumn(5, 2))
  attendanceRate: number;

  /** 의결 건수 */
  @Column({ type: 'int', default: 0 })
  resolutions: number;

  /** 그중 처리 완료 건수 */
  @Column({ type: 'int', default: 0 })
  processed: number;

  @Column({ type: 'text', nullable: true })
  note: string | null;
}
