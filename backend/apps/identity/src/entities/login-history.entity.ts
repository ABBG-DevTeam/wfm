import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 로그인 이력 — 관리자 접속이력 화면(원본 `/admin/manager/history`)의 원본 데이터.
 * 로그인 성공마다 한 줄 쌓는다. 실패는 남기지 않는다(성공 접속 기록이 목적).
 * 조직(orgId)으로 스코프해 조회한다 — 남의 조직 접속을 못 본다.
 */
@Entity('login_history')
@Index(['orgId', 'createdAt'])
export class LoginHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  orgId: string;

  @Column({ type: 'uuid' })
  userId: string;

  /** 접속 당시 이메일 — 사용자가 나중에 지워져도 이력엔 남는다 */
  @Column()
  email: string;

  /** 클라이언트 IP. 게이트웨이가 헤더로 넘긴다(프록시 뒤라 req.ip는 게이트웨이 IP다). */
  @Column({ nullable: true })
  ip: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
