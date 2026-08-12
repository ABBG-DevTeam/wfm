import { Column, Entity, Index } from 'typeorm';
import { TenantBaseEntity } from '@app/common';
import { decimalColumn } from './numeric.transformer';
import type { ContractorType, SafetyGrade } from '@app/contracts';

/**
 * ── 업체 — 원도급사(above) / 하수급사(under) ──────────────────────────────
 * 한 테이블에 `type`으로 구분한다. 컬럼이 거의 같고, 화면도 목록·등록·수정이 대칭이며,
 * 대시보드가 둘을 나란히 세워 비교하기 때문이다(하수급사 순위에 원도급사가 섞이면 안 되므로
 * 집계 쪽에서 type을 반드시 건다).
 *
 * `loginId`는 이 업체의 로그인 계정이다 — 가디언에는 **회원가입이 없고**
 * 최고관리자가 계정을 발급한다. 실제 인증 주체는 identity의 user이고 여기선 표시용으로 든다.
 */
@Entity('contractors')
@Index(['tenantId', 'type'])
@Index(['tenantId', 'businessNo'], { unique: true })
export class Contractor extends TenantBaseEntity {
  @Column({ type: 'varchar' })
  type: ContractorType;

  @Column()
  name: string;

  /** 사업자등록번호 — 조직 안에서 유일 */
  @Column()
  businessNo: string;

  @Column({ type: 'varchar', nullable: true })
  representative: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  /** 로그인 아이디 (identity user와 연결) */
  @Column({ type: 'varchar', nullable: true })
  loginId: string | null;

  /** identity의 user id — 이 업체 계정으로 로그인했을 때의 주체 */
  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ type: 'varchar', nullable: true })
  zipcode: string | null;

  @Column({ type: 'varchar', nullable: true })
  addr1: string | null;

  @Column({ type: 'varchar', nullable: true })
  addr2: string | null;

  /** 안전 슬로건 — 원도급사 회사정보 화면에서 입력, 대시보드 상단에 노출 */
  @Column({ type: 'varchar', nullable: true })
  slogan: string | null;

  /** 주요 공정 */
  @Column({ type: 'varchar', nullable: true })
  process: string | null;

  // ── 연간 목표 (대시보드 위험경보 위젯의 분모) ──
  @Column({ type: 'int', nullable: true })
  noAccidentTarget: number | null;

  @Column({ type: 'int', nullable: true })
  accidentTarget: number | null;

  @Column({ type: 'int', nullable: true })
  lawsTarget: number | null;

  @Column({ type: 'int', nullable: true })
  etcTarget: number | null;

  /**
   * 안전점수·등급 — 진단 집계에서 계산해 캐시한다(원본이 아니라 파생값).
   * 순위 화면이 매번 전체 진단을 합산하면 느려서, 집계 시점에 여기 써 둔다.
   */
  @Column(decimalColumn(6, 2))
  safetyScore: number;

  @Column({ type: 'varchar', nullable: true })
  safetyGrade: SafetyGrade | null;

  @Column({ default: true })
  active: boolean;
}
