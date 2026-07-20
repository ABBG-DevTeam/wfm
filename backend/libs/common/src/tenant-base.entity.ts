import {
  Column,
  CreateDateColumn,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * ── 테넌트 소속 엔티티의 공통 베이스 ──────────────────────────────────────
 * 모든 도메인 테이블이 반드시 갖춰야 하는 네 가지:
 *
 *  - `id`         uuid — 테넌트 간 id 추측/충돌이 불가능하도록 순번이 아닌 uuid
 *  - `tenantId`   조직 격리 키. **모든 조회가 이 값으로 필터된다** (scopeByRole의 1차 불변식)
 *  - `createdBy`  등록자 userId. 역할 스코프(member는 본인 등록분만)의 기준
 *  - `createdAt` / `updatedAt`  감사(audit)의 최소선 — "언제 바뀌었나"를 못 대답하면
 *                안전관리 기록으로서 가치가 없다
 *
 * 상속으로 강제해 두면 새 엔티티에서 이 중 하나를 빠뜨릴 수가 없다.
 * (부모-자식 관계인 하위 테이블 등 createdBy가 무의미한 곳은 상속하지 않고 직접 선언한다)
 * ─────────────────────────────────────────────────────────────────────────
 */
export abstract class TenantBaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 테넌트 격리 키 (= 조직 id). 모든 조회는 이 값으로 필터된다. */
  @Index()
  @Column()
  tenantId: string;

  /** 등록자 userId (identity 소유. 여기선 참조만) */
  @Column()
  createdBy: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
