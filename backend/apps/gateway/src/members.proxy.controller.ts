import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { forward } from './forward.util';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { Roles } from './roles.decorator';
import { CreateMemberDto } from './dto';

/**
 * 조직 멤버 관리 — owner/admin만 멤버를 추가할 수 있다 (RBAC).
 * orgId는 검증된 토큰에서 주입(클라이언트가 못 정함).
 */
@ApiTags('members')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('members')
export class MembersProxyController {
  private readonly identityUrl =
    process.env.IDENTITY_HTTP_URL || 'http://localhost:3001';

  constructor(private readonly http: HttpService) {}

  /** 신원 헤더 — 검증된 토큰에서만 나온다(클라이언트가 못 정함). */
  private headers(req: any) {
    return {
      'x-org-id': req.user.orgId,
      'x-user-id': req.user.userId,
      'x-user-role': req.user.role, // 권한상승 방지(자기보다 높은 역할 부여·삭제 금지)에 identity가 사용
      'x-correlation-id': req.id,
    };
  }

  @ApiOperation({ summary: '조직에 멤버 추가 (owner/admin 전용)' })
  @Roles('owner', 'admin')
  @Post()
  create(@Body() body: CreateMemberDto, @Req() req: any) {
    return forward(this.http, { method: 'POST', url: `${this.identityUrl}/auth/members`, data: body, headers: this.headers(req) });
  }

  @ApiOperation({ summary: '조직 멤버(관리자) 목록' })
  @Roles('owner', 'admin')
  @Get()
  list(@Req() req: any) {
    return forward(this.http, { method: 'GET', url: `${this.identityUrl}/auth/members`, headers: this.headers(req) });
  }

  /** 접속이력 — `:id`보다 위. 아래 두면 'history'가 멤버 id로 잡힌다. */
  @ApiOperation({ summary: '조직 접속이력 (owner/admin 전용)' })
  @Roles('owner', 'admin')
  @Get('history')
  history(@Req() req: any) {
    return forward(this.http, { method: 'GET', url: `${this.identityUrl}/auth/login-history`, headers: this.headers(req) });
  }

  @ApiOperation({ summary: '멤버 역할 수정 (owner/admin 전용)' })
  @Roles('owner', 'admin')
  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, { method: 'PATCH', url: `${this.identityUrl}/auth/members/${id}`, data: body, headers: this.headers(req) });
  }

  @ApiOperation({ summary: '멤버 삭제 (owner/admin 전용)' })
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, { method: 'DELETE', url: `${this.identityUrl}/auth/members/${id}`, headers: this.headers(req) });
  }
}
