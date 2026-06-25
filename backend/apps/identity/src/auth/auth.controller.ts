import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';
import { CreateMemberDto, LoginDto, SignupDto, UpdateMemberDto } from './auth.dto';

/** HTTP 진입점 — 가입/로그인/세션/멤버관리. */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  @Post('signup')
  signup(@Body() dto: SignupDto) {
    return this.auth.signup(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto, @Headers('x-real-ip') ip?: string) {
    return this.auth.login(dto, ip);
  }

  /**
   * ── 세션 ──
   * 리프레시 토큰은 **게이트웨이가 httpOnly 쿠키에서 꺼내 본문에 실어** 여기로 보낸다.
   * identity는 쿠키를 모른다 — 쿠키는 브라우저와 게이트웨이 사이의 약속이다.
   */
  @Post('refresh')
  refresh(@Body() body: { refreshToken?: string }) {
    return this.sessions.rotate(body?.refreshToken);
  }

  @Post('logout')
  logout(@Body() body: { refreshToken?: string }) {
    return this.sessions.logout(body?.refreshToken);
  }

  /** 전 기기 로그아웃 — 게이트웨이가 검증한 토큰의 userId로만 자기 세션을 끊는다. */
  @Post('logout-all')
  logoutAll(@Headers('x-user-id') userId: string) {
    if (!userId) throw new BadRequestException('x-user-id 헤더가 필요합니다.');
    return this.sessions.logoutAll(userId);
  }

  /** 조직 접속이력 (owner/admin — 게이트웨이 RBAC로 막는다). */
  @Get('login-history')
  loginHistory(@Headers('x-org-id') orgId: string) {
    if (!orgId) throw new BadRequestException('x-org-id 헤더가 필요합니다.');
    return this.auth.listLoginHistory(orgId);
  }

  /**
   * 같은 조직에 멤버 추가. 조직 컨텍스트(x-org-id)·호출자 역할(x-user-role)은
   * 게이트웨이가 검증된 토큰에서 주입한다.
   *  - 1차 인가(owner/admin 라우트 접근)는 게이트웨이에서.
   *  - 2차(권한상승 방지: 자기보다 높은 역할 부여 금지)는 서비스에서 callerRole로.
   */
  @Post('members')
  createMember(
    @Headers('x-org-id') orgId: string,
    @Headers('x-user-role') callerRole: string,
    @Body() dto: CreateMemberDto,
  ) {
    if (!orgId) throw new BadRequestException('x-org-id 헤더가 필요합니다.');
    return this.auth.createMember(orgId, callerRole, dto);
  }

  /** 조직 멤버(관리자) 목록 — 조직 스코프. */
  @Get('members')
  listMembers(@Headers('x-org-id') orgId: string) {
    if (!orgId) throw new BadRequestException('x-org-id 헤더가 필요합니다.');
    return this.auth.listMembers(orgId);
  }

  @Patch('members/:id')
  updateMember(
    @Headers('x-org-id') orgId: string,
    @Headers('x-user-role') callerRole: string,
    @Param('id') id: string,
    @Body() dto: UpdateMemberDto,
  ) {
    if (!orgId) throw new BadRequestException('x-org-id 헤더가 필요합니다.');
    return this.auth.updateMember(orgId, id, callerRole, dto);
  }

  @Delete('members/:id')
  removeMember(
    @Headers('x-org-id') orgId: string,
    @Headers('x-user-role') callerRole: string,
    @Headers('x-user-id') callerId: string,
    @Param('id') id: string,
  ) {
    if (!orgId) throw new BadRequestException('x-org-id 헤더가 필요합니다.');
    return this.auth.removeMember(orgId, id, callerRole, callerId);
  }
}
