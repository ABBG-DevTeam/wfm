import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import type { AttendanceGroup } from '@app/contracts';

/**
 * ── 출역현황 — 일자별 **집계** ────────────────────────────────────────────
 * ⚠️ 개인별 출퇴근 기록이 아니다. 원본 화면은 근로자/관리자/기술인 3구분 × 속성별
 * **머릿수**를 한 줄씩 입력받는다(외국인 128, 고령자 64, 남 452, 여 46 …).
 *
 * 개인 단위로 잡지 않은 이유가 원본에 있다: 현장 출입은 별도 게이트 시스템이 관리하고,
 * 이 제품은 그 결과를 안전관리 관점으로 받아 적는 자리다.
 * (개인 단위가 필요해지면 여기 대신 새 테이블을 만들고 이 표를 뷰로 돌린다.)
 *
 * 남/여/기타의 합이 총원이다. 외국인·고령자·신규는 그 안의 **중복 가능한 부분집합**이라
 * 합계에 더하지 않는다 — 화면의 합계 컬럼도 남+여+기타만 더한다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Entity('attendances')
@Index(['tenantId', 'siteId', 'workDate', 'group'], { unique: true })
export class Attendance extends TenantBaseEntity {
  @Column({ type: 'uuid' })
  siteId: string;

  @Column({ type: 'date' })
  workDate: string;

  /** 근로자 / 관리자 / 기술인 */
  @Column({ type: 'varchar' })
  group: AttendanceGroup;

  // ── 부분집합 (합계에 더하지 않는다) ──
  @Column({ type: 'int', default: 0 })
  foreigner: number;

  @Column({ type: 'int', default: 0 })
  elderly: number;

  /** 신규 투입 인원 */
  @Column({ type: 'int', default: 0 })
  newcomer: number;

  // ── 총원 구성 (이 셋의 합이 총원) ──
  @Column({ type: 'int', default: 0 })
  male: number;

  @Column({ type: 'int', default: 0 })
  female: number;

  @Column({ type: 'int', default: 0 })
  other: number;
}
