import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';

/**
 * ── 보건(건강검진) 관리 — 분기별 집계 ─────────────────────────────────────
 * 대시보드가 보여주는 건 3개 숫자뿐이다: 집중관리 대상 · 뇌심혈관 고위험 · 유소견자.
 *
 * **개인 건강정보를 여기 담지 않는다.** 민감정보(건강진단 결과)는 보관 근거와
 * 접근통제 요건이 다른 데이터고, 화면이 요구하는 건 머릿수뿐이다.
 * 개인 단위 관리가 필요해지면 별도 테이블 + 별도 권한으로 분리한다
 * (기술인 쪽엔 `healthStatus` 코드 하나만 둔다).
 * ─────────────────────────────────────────────────────────────────────────
 */
@Entity('health_records')
@Index(['tenantId', 'siteId', 'year', 'quarter'], { unique: true })
export class HealthRecord extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  siteId: string;

  @Column({ type: 'int' })
  year: number;

  @Column({ type: 'int' })
  quarter: number;

  /** 집중관리 대상 인원 */
  @Column({ type: 'int', default: 0 })
  focusCount: number;

  /** 뇌심혈관질환 고위험군 */
  @Column({ type: 'int', default: 0 })
  cardioHighCount: number;

  /** 유소견자 */
  @Column({ type: 'int', default: 0 })
  findingCount: number;

  /** 검진 대상 인원 — 수검률 계산용 */
  @Column({ type: 'int', default: 0 })
  targetCount: number;

  /** 실제 수검 인원 */
  @Column({ type: 'int', default: 0 })
  examinedCount: number;
}
