import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { AppException, canAssignRole, RESPONSE_CODE } from '@app/common';
import { Organization } from '../entities/organization.entity';
import { User } from '../entities/user.entity';
import { LoginHistory } from '../entities/login-history.entity';
import { CreateMemberDto, LoginDto, SignupDto, UpdateMemberDto } from './auth.dto';
import { SessionService } from './session.service';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(Organization) private orgs: Repository<Organization>,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(LoginHistory) private history: Repository<LoginHistory>,
    private sessions: SessionService,
  ) {}

  /**
   * 사용자 저장. email unique 위반(Postgres 23505)을 409로 변환한다.
   * findOne 선검사와 save 사이의 동시성 경쟁(둘 다 통과 후 한쪽이 unique 위반 → 500)을 막는 안전망.
   */
  private async saveUser(data: Partial<User>) {
    try {
      return await this.users.save(this.users.create(data));
    } catch (e: any) {
      if (e?.code === '23505') throw AppException.conflict(RESPONSE_CODE.AUTH_EMAIL_DUPLICATED);
      throw e;
    }
  }

  /** 조직 + 첫 사용자를 함께 생성한다. (조직=테넌트) */
  async signup(dto: SignupDto) {
    const existing = await this.users.findOne({ where: { email: dto.email } });
    if (existing) throw AppException.conflict(RESPONSE_CODE.AUTH_EMAIL_DUPLICATED);

    const org = await this.orgs.save(this.orgs.create({ name: dto.orgName }));
    const passwordHash = await bcrypt.hash(dto.password, 10);
    // 조직을 만든 첫 사용자는 owner.
    const user = await this.saveUser({ orgId: org.id, email: dto.email, passwordHash, role: 'owner' });

    return { userId: user.id, orgId: org.id, email: user.email, role: user.role };
  }

  /**
   * 같은 조직에 멤버 추가. (gateway에서 owner/admin만 호출하도록 1차 인가)
   * 2차(권한상승 방지): 호출자 역할(callerRole)이 부여하려는 역할보다 낮으면 거부.
   * → admin이 owner/admin을 만드는 상승을 identity 안에서도 막는다(게이트웨이만 믿지 않음).
   */
  async createMember(orgId: string, callerRole: string | undefined, dto: CreateMemberDto) {
    if (!canAssignRole(callerRole, dto.role)) {
      throw AppException.forbidden(RESPONSE_CODE.AUTH_ROLE_ASSIGN_DENIED, {
        caller: callerRole ?? 'unknown',
        target: dto.role,
      });
    }
    const existing = await this.users.findOne({ where: { email: dto.email } });
    if (existing) throw AppException.conflict(RESPONSE_CODE.AUTH_EMAIL_DUPLICATED);

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.saveUser({ orgId, email: dto.email, passwordHash, role: dto.role });
    return { userId: user.id, orgId, email: user.email, role: user.role };
  }

  /**
   * 검증 후 토큰 발급. 액세스(짧음) + 리프레시(길다, Redis 세션에 등록)를 함께 준다.
   * payload에 orgId를 넣어 이후 모든 서비스가 테넌트를 안다.
   * **리프레시 토큰은 게이트웨이가 httpOnly 쿠키로 바꿔 담고 본문에서 지운다** — 브라우저 JS에 노출 금지.
   */
  async login(dto: LoginDto, ip?: string) {
    const user = await this.users.findOne({ where: { email: dto.email } });
    if (!user) throw AppException.unauthorized(RESPONSE_CODE.AUTH_INVALID_CREDENTIALS);

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw AppException.unauthorized(RESPONSE_CODE.AUTH_INVALID_CREDENTIALS);

    const tokens = await this.sessions.issue(user);

    // 성공 접속 기록. 이력 저장이 실패해도 로그인은 막지 않는다(부가 기능이 인증을 무너뜨리면 안 된다).
    try {
      await this.history.save(
        this.history.create({ orgId: user.orgId, userId: user.id, email: user.email, ip: ip ?? null }),
      );
    } catch {
      /* 이력 실패는 삼킨다 */
    }
    return { ...tokens, userId: user.id, orgId: user.orgId, email: user.email, role: user.role };
  }

  /** 조직 접속이력 — 최근순, 최대 200건. 조직 스코프. */
  async listLoginHistory(orgId: string) {
    const rows = await this.history.find({
      where: { orgId },
      order: { createdAt: 'DESC' },
      take: 200,
    });
    return { rows: rows.map((h) => ({ id: h.id, email: h.email, ip: h.ip, createdAt: h.createdAt })), total: rows.length };
  }

  /** gRPC로 다른 서비스가 호출하는 사용자 조회. */
  async getUser(id: string) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw AppException.notFound(RESPONSE_CODE.AUTH_USER_NOT_FOUND);
    return { id: user.id, email: user.email, orgId: user.orgId };
  }

  // ── 조직 멤버(관리자) 관리 ──────────────────────────────────────────────
  // ⚠️ 전부 **호출자 조직(orgId)으로 스코프**한다. 다른 조직의 계정을 id로 건드릴 수 없어야 한다.

  /** 조직 멤버 목록. 페이지네이션 없이 조직 인원만 준다(관리자는 소수다). */
  async listMembers(orgId: string) {
    const users = await this.users.find({ where: { orgId }, order: { createdAt: 'ASC' } });
    const rows = users.map((u) => ({ id: u.id, email: u.email, role: u.role, createdAt: u.createdAt }));
    return { rows, total: rows.length };
  }

  /**
   * 멤버 역할 변경. 두 가지를 막는다:
   *  1) 권한상승 — 자기보다 높은 역할을 못 준다(canAssignRole).
   *  2) owner 변경 — 조직 소유자는 이 경로로 바꾸지 않는다(소유권 이전은 별도 절차).
   */
  async updateMember(orgId: string, id: string, callerRole: string | undefined, dto: UpdateMemberDto) {
    const user = await this.users.findOne({ where: { id, orgId } });
    if (!user) throw AppException.notFound(RESPONSE_CODE.AUTH_USER_NOT_FOUND);
    if (user.role === 'owner') throw AppException.forbidden(RESPONSE_CODE.AUTH_ROLE_ASSIGN_DENIED);
    // **대상의 현재 역할**도 가드한다(removeMember와 동일). 안 그러면 admin이 동료 admin을
    // member로 강등한 뒤 삭제해 removeMember의 동급 보호를 우회한다(demote-then-delete).
    if (!canAssignRole(callerRole, user.role)) throw AppException.forbidden(RESPONSE_CODE.AUTH_ROLE_ASSIGN_DENIED);
    if (dto.role && dto.role !== user.role) {
      if (!canAssignRole(callerRole, dto.role)) {
        throw AppException.forbidden(RESPONSE_CODE.AUTH_ROLE_ASSIGN_DENIED);
      }
      user.role = dto.role;
    }
    await this.users.save(user);
    return { id: user.id, email: user.email, role: user.role };
  }

  /**
   * 멤버 삭제. owner·본인은 못 지운다(자기 잠금·소유자 삭제 방지),
   * 그리고 자기 권한으로 부여할 수 없는 역할(=자기보다 높은/같은 권한)은 못 지운다.
   */
  async removeMember(orgId: string, id: string, callerRole: string | undefined, callerId: string | undefined) {
    const user = await this.users.findOne({ where: { id, orgId } });
    if (!user) throw AppException.notFound(RESPONSE_CODE.AUTH_USER_NOT_FOUND);
    if (user.role === 'owner') throw AppException.forbidden(RESPONSE_CODE.AUTH_ROLE_ASSIGN_DENIED);
    if (user.id === callerId) throw AppException.forbidden(RESPONSE_CODE.AUTH_ROLE_ASSIGN_DENIED);
    if (!canAssignRole(callerRole, user.role)) throw AppException.forbidden(RESPONSE_CODE.AUTH_ROLE_ASSIGN_DENIED);
    await this.users.remove(user);
    return { id };
  }
}
