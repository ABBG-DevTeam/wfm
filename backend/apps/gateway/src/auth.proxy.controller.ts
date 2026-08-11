import { Body, Controller, Post, Req, Res, UseGuards } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { forward } from './forward.util';
import { LoginDto, SignupDto } from './dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './cookie.util';

/**
 * ── 인증 라우트 ───────────────────────────────────────────────────────────
 * 가입·로그인·갱신은 토큰이 없는 상태에서 호출되므로 인증 가드 없이 전달한다
 * (전 기기 로그아웃만 예외 — 누구의 세션인지 알아야 한다).
 *
 * **리프레시 토큰은 이 컨트롤러 밖으로 나가지 않는다.** identity가 본문에 실어 주면
 * 여기서 httpOnly 쿠키로 옮겨 담고 본문에서 지운다 — 브라우저 JS에 닿지 않게.
 *
 * 무차별 대입 방지: 로그인·가입은 IP당 1분 10회. 갱신·로그아웃은 정상 사용에서도
 * 자주 불리므로(액세스 15분마다 1회 × 사무실 공용 IP) 따로 60회로 둔다 —
 * 여기에 10회를 걸면 여러 명이 같은 IP를 쓸 때 멀쩡한 세션이 429로 끊긴다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Throttle({ default: { ttl: 60000, limit: 10 } })
@ApiTags('auth')
@Controller('auth')
export class AuthProxyController {
  private readonly identityUrl =
    process.env.IDENTITY_HTTP_URL || 'http://localhost:3001';

  constructor(private readonly http: HttpService) {}

  @ApiOperation({ summary: '회원가입 — 조직(테넌트) + 첫 사용자 생성' })
  @Post('signup')
  signup(@Body() body: SignupDto, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${this.identityUrl}/auth/signup`,
      data: body,
      headers: { 'x-correlation-id': req.id },
    });
  }

  @ApiOperation({
    summary: '로그인 — 액세스 토큰(본문) + 리프레시 토큰(httpOnly 쿠키) 발급',
  })
  @Post('login')
  async login(
    @Body() body: LoginDto,
    @Req() req: Request & { id?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await forward(this.http, {
      method: 'POST',
      url: `${this.identityUrl}/auth/login`,
      data: body,
      // 접속이력에 남길 클라이언트 IP. 프록시 뒤라 x-forwarded-for가 원 IP다(없으면 req.ip).
      headers: {
        'x-correlation-id': req.id,
        'x-real-ip': ((req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.ip || '').trim(),
      },
    });
    return this.handOffRefresh(req, res, result);
  }

  @ApiOperation({
    summary: '액세스 토큰 갱신 — 쿠키의 리프레시를 회전시킨다(1회용)',
  })
  @Throttle({ default: { ttl: 60000, limit: 60 } })
  @Post('refresh')
  async refresh(
    @Req() req: Request & { id?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const result = await forward(this.http, {
        method: 'POST',
        url: `${this.identityUrl}/auth/refresh`,
        data: { refreshToken: readRefreshCookie(req) },
        headers: { 'x-correlation-id': req.id },
      });
      return this.handOffRefresh(req, res, result);
    } catch (e) {
      // 갱신이 거부됐으면 그 쿠키는 죽은 것이다 — 지워야 프론트가 매번 재시도하지 않는다.
      clearRefreshCookie(req, res);
      throw e;
    }
  }

  @ApiOperation({ summary: '로그아웃 — 이 세션의 리프레시를 서버에서 폐기 + 쿠키 삭제' })
  @Throttle({ default: { ttl: 60000, limit: 60 } })
  @Post('logout')
  async logout(
    @Req() req: Request & { id?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = readRefreshCookie(req);
    // 쿠키는 **무조건** 지운다. 서버 폐기가 실패해도 이 브라우저는 로그아웃돼야 한다.
    clearRefreshCookie(req, res);
    if (!refreshToken) return { revoked: 0 };
    try {
      return await forward(this.http, {
        method: 'POST',
        url: `${this.identityUrl}/auth/logout`,
        data: { refreshToken },
        headers: { 'x-correlation-id': req.id },
      });
    } catch {
      // 로그아웃은 멱등이다 — identity가 죽어 있어도 사용자에게 에러를 던지지 않는다.
      return { revoked: 0 };
    }
  }

  @ApiOperation({ summary: '전 기기 로그아웃 — 내 모든 세션 폐기' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { ttl: 60000, limit: 60 } })
  @Post('logout-all')
  async logoutAll(
    @Req() req: Request & { id?: string; user?: { userId: string } },
    @Res({ passthrough: true }) res: Response,
  ) {
    clearRefreshCookie(req, res);
    return forward(this.http, {
      method: 'POST',
      url: `${this.identityUrl}/auth/logout-all`,
      headers: { 'x-correlation-id': req.id, 'x-user-id': req.user!.userId },
    });
  }

  /**
   * identity 응답에서 리프레시 토큰을 **꺼내 쿠키로 옮기고 본문에서 지운다**.
   * 응답 봉투는 게이트웨이 인터셉터가 씌우므로 여기서는 payload만 만진다.
   */
  private handOffRefresh(req: Request, res: Response, result: any) {
    const payload = result?.payload ?? result;
    const { refreshToken, refreshExpiresIn, ...rest } = payload ?? {};
    if (refreshToken) setRefreshCookie(req, res, refreshToken, Number(refreshExpiresIn) || 0);
    return rest;
  }
}
