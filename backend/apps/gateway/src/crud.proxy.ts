import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  type Type,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Role } from '@app/common';
import { forward } from './forward.util';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { Roles } from './roles.decorator';
import { CORE_URL, contextHeaders } from './proxy.base';

/**
 * ── 프록시 컨트롤러 공장 ──────────────────────────────────────────────────
 * 게이트웨이가 리소스마다 하는 일은 **완전히 똑같다**: 검증된 신원을 헤더에 주입해
 * core로 전달. 리소스가 12개라 손으로 쓰면 같은 코드가 12벌 생기고, 그중 한 곳에서
 * `@Roles`를 빠뜨리면 그게 곧 권한 구멍이 된다.
 *
 * 그래서 **한 곳에서 찍어낸다** — 권한 정책이 이 파일 하나에 모여 있고,
 * 리소스별 차이(경로·DTO·역할·추가 라우트)만 인자로 받는다.
 *
 * 표준 정책:
 *   조회(GET)  → 인증된 누구나. 목록을 못 보면 아무 일도 할 수 없다.
 *   쓰기       → 기본 owner/admin. 리소스별로 `writeRoles`로 넓힐 수 있다.
 *   삭제       → 기본 owner/admin. 되돌리기 어려운 작업이라 더 좁힐 수 있다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export interface CrudProxyOptions {
  /** URL 경로 = core의 경로와 같다 (게이트웨이는 이름을 바꾸지 않는다) */
  path: string;
  /** Swagger 태그 — '리소스 · 한글이름' */
  tag: string;
  createDto?: Type<unknown>;
  updateDto?: Type<unknown>;
  /** 쓰기 허용 역할 (기본 owner/admin) */
  writeRoles?: Role[];
  /** 삭제 허용 역할 (기본 쓰기와 동일) */
  deleteRoles?: Role[];
  /** 상세 조회를 노출할 것인가 (목록만 있는 리소스가 있다) */
  detail?: boolean;
  /** 이 리소스에 없는 동작 */
  without?: ('create' | 'update' | 'delete')[];
}

const DEFAULT_WRITE: Role[] = ['owner', 'admin'];

export function createCrudProxy(options: CrudProxyOptions): Type<unknown> {
  const {
    path,
    tag,
    createDto = Object,
    updateDto = Object,
    writeRoles = DEFAULT_WRITE,
    deleteRoles = writeRoles,
    detail = true,
    without = [],
  } = options;

  const has = (op: 'create' | 'update' | 'delete') => !without.includes(op);
  const url = (suffix = '') => `${CORE_URL()}/${path}${suffix}`;

  @ApiTags(tag)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Controller(path)
  class CrudProxyController {
    constructor(readonly http: HttpService) {}

    @ApiOperation({ summary: `${tag} 목록` })
    @Get()
    list(@Query() query: Record<string, string>, @Req() req: any) {
      return forward(this.http, {
        method: 'GET',
        url: url(),
        params: query,
        headers: contextHeaders(req),
      });
    }

    @ApiOperation({ summary: `${tag} 상세` })
    @Get(':id')
    get(@Param('id') id: string, @Req() req: any) {
      return forward(this.http, {
        method: 'GET',
        url: url(`/${id}`),
        headers: contextHeaders(req),
      });
    }

    @ApiOperation({ summary: `${tag} 등록` })
    @Roles(...writeRoles)
    @Post()
    create(@Body() body: unknown, @Req() req: any) {
      return forward(this.http, {
        method: 'POST',
        url: url(),
        data: body,
        headers: contextHeaders(req),
      });
    }

    @ApiOperation({ summary: `${tag} 수정` })
    @Roles(...writeRoles)
    @Patch(':id')
    update(@Param('id') id: string, @Body() body: unknown, @Req() req: any) {
      return forward(this.http, {
        method: 'PATCH',
        url: url(`/${id}`),
        data: body,
        headers: contextHeaders(req),
      });
    }

    @ApiOperation({ summary: `${tag} 삭제` })
    @Roles(...deleteRoles)
    @Delete(':id')
    remove(@Param('id') id: string, @Req() req: any) {
      return forward(this.http, {
        method: 'DELETE',
        url: url(`/${id}`),
        headers: contextHeaders(req),
      });
    }
  }

  const proto = CrudProxyController.prototype as unknown as Record<string, unknown>;
  // 없는 동작은 라우트 자체를 지운다 — 405가 아니라 404가 나야 한다
  if (!detail) delete proto.get;
  if (!has('create')) delete proto.create;
  if (!has('update')) delete proto.update;
  if (!has('delete')) delete proto.remove;

  /**
   * Swagger 본문 스키마는 **@ApiBody로만** 붙인다.
   *
   * ⚠️ 여기서 `design:paramtypes`에 DTO를 심으면 안 된다. 게이트웨이의
   * `ValidationPipe({ whitelist: true })`가 그 DTO로 본문을 검증하는데,
   * 이 DTO들엔 class-validator 데코레이터가 하나도 없다(문서 전용이므로).
   * whitelist는 "검증 데코레이터가 없는 속성"을 전부 잘라내므로 **본문이 `{}`가 되어**
   * core에 빈 요청이 간다 — 400 VALIDATION_FAILED가 나는데 원인은 게이트웨이에 있다.
   * 실제로 한 번 밟은 함정이다.
   */
  if (has('create') && createDto !== Object) {
    ApiBody({ type: createDto })(proto, 'create', {
      value: proto.create,
    } as PropertyDescriptor);
  }
  if (has('update') && updateDto !== Object) {
    ApiBody({ type: updateDto })(proto, 'update', {
      value: proto.update,
    } as PropertyDescriptor);
  }

  Object.defineProperty(CrudProxyController, 'name', { value: proxyClassName(path) });
  return CrudProxyController;
}

/** `health-records` → `HealthRecordsProxyController` */
function proxyClassName(path: string): string {
  const pascal = path
    .split(/[-/]/)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join('');
  return `${pascal}ProxyController`;
}
