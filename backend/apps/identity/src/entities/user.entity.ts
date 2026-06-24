import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 소속 조직(테넌트) id */
  @Column()
  orgId: string;

  /**
   * 이메일은 전역 unique = "한 사람 = 한 조직" 모델(의도적).
   * 한 사용자가 여러 조직에 속해야 하는 제품이면 이 제약을 (orgId, email) 복합 unique로 바꾼다.
   */
  @Index({ unique: true })
  @Column()
  email: string;

  /** bcrypt 해시. 평문 비밀번호는 절대 저장하지 않는다. */
  @Column()
  passwordHash: string;

  /** 조직 내 역할 (RBAC): owner | admin | member */
  @Column({ default: 'member' })
  role: string;

  @CreateDateColumn()
  createdAt: Date;
}
