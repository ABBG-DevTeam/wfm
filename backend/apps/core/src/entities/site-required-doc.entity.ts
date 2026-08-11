import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import type { DocumentValidity, Duty } from '@app/contracts';

/**
 * ── 현장 × 직무별 필수서류 정의 ───────────────────────────────────────────
 * "이 현장에서 **신호수**로 일하려면 신호수 교육이수증(유효기간 12개월)이 있어야 한다"를
 * 데이터로 표현한 것. 현장 등록 화면 하단에서 행을 추가해 정의한다.
 *
 * **기술인 서류상태(🔴🟡🟢)는 전부 이 표에서 파생된다.**
 *   그 기술인의 직무 → 필요한 서류 목록 → 제출 여부·만료일 → 3색 판정
 * 그래서 여기 한 행을 추가하면 그 직무의 기존 기술인이 전원 🔴로 바뀐다. 의도된 동작이다
 * (새 법정 서류가 생겼는데 아무도 안 낸 상태가 정확히 그 뜻이다).
 * ─────────────────────────────────────────────────────────────────────────
 */
@Entity('site_required_docs')
@Index(['tenantId', 'siteId', 'duty'])
export class SiteRequiredDoc extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  siteId: string;

  /** 이 서류를 요구하는 직무 */
  @Column({ type: 'varchar' })
  duty: Duty;

  /** 서류명 (예: 신호수 교육이수증, 건강진단 결과서) */
  @Column()
  docName: string;

  /** 유효기간 — 만료일 계산의 기준. `original`이면 만료 없음. */
  @Column({ type: 'varchar', default: 'original' })
  validity: DocumentValidity;

  /**
   * 만료 며칠 전부터 🟡(갱신준비)로 볼 것인가.
   * 기본 30일 — 현장에서 서류 갱신에 통상 2~4주가 걸린다.
   */
  @Column({ type: 'int', default: 30 })
  renewalWindowDays: number;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;
}
