import {
  Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { forward } from './forward.util';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { Roles } from './roles.decorator';
import { CORE_URL, contextHeaders } from './proxy.base';
import { createCrudProxy } from './crud.proxy';
import {
  CreateContractorDto,
  CreateDiagnosticDto,
  CreateEngineerDto,
  CreateEvaluationDto,
  CreateMachineDto,
  CreateNoticeDto,
  CreateReferenceDto,
  CreateSiteDto,
  CreateVocDto,
  DecideDiagnosticDto,
  ReplyVocDto,
  SaveAttendanceDto,
  SaveCommitteeDto,
  SaveEvaluationItemsDto,
  SaveHealthDto,
  UpdateContractorDto,
  UpdateDiagnosticDto,
  UpdateEngineerDto,
  UpdateEvaluationDto,
  UpdateMachineDto,
  UpdateNoticeDto,
  UpdateReferenceDto,
  UpdateSiteDto,
} from './domain.dto';

/**
 * ── 도메인 프록시 ─────────────────────────────────────────────────────────
 * 표준 CRUD는 `createCrudProxy`로 찍어내고, **리소스 고유 동작만** 여기 손으로 쓴다.
 * 권한 정책이 한눈에 보이도록 아래 표를 지킨다:
 *
 *   | 리소스        | 조회      | 쓰기          | 비고                              |
 *   |---------------|-----------|---------------|-----------------------------------|
 *   | 평가표·현장   | 전원      | owner/admin   | 마스터가 흔들리면 집계가 흔들린다 |
 *   | 업체·기술인   | 전원      | owner/admin   |                                   |
 *   | 진단          | 전원      | **member 포함** | 현장에서 직접 등록해야 한다     |
 *   | 진단 승인     | —         | owner/admin   | 점수 확정은 관리자만              |
 *   | 출역·기계     | 전원      | member 포함   | 현장 일상 입력                    |
 *   | 위원회·보건   | 전원      | owner/admin   | 분기 실적                         |
 *   | 공지·자료실   | 전원      | owner/admin   |                                   |
 *   | VOC 등록      | 전원      | member 포함   | 건의는 누구나 올린다              |
 *   | VOC 답변      | —         | owner/admin   |                                   |
 * ─────────────────────────────────────────────────────────────────────────
 */

// ── 표준 CRUD ─────────────────────────────────────────────────────────────
export const ContractorsProxyController = createCrudProxy({
  path: 'contractors',
  tag: 'contractors · 업체(원도급사·하수급사)',
  createDto: CreateContractorDto,
  updateDto: UpdateContractorDto,
});

export const MachinesProxyController = createCrudProxy({
  path: 'machines',
  tag: 'machines · 건설기계',
  createDto: CreateMachineDto,
  updateDto: UpdateMachineDto,
  // 장비 투입·반출은 현장에서 일어난다 — 관리자만 쓰게 하면 현황이 늘 낡는다
  writeRoles: ['owner', 'admin', 'member'],
});

export const NoticesProxyController = createCrudProxy({
  path: 'notices',
  tag: 'notices · 공지사항',
  createDto: CreateNoticeDto,
  updateDto: UpdateNoticeDto,
});

export const ReferencesProxyController = createCrudProxy({
  path: 'references',
  tag: 'references · 자료실',
  createDto: CreateReferenceDto,
  updateDto: UpdateReferenceDto,
});


/**
 * 현장 — `:id`보다 먼저 와야 하는 하위 라우트(`/:id/lines`)가 있어 손으로 쓴다.
 * (라우트 순서는 클래스 본문의 선언 순서로 정해져서 공장으로는 못 끼워 넣는다)
 */
@ApiTags('sites · 현장')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('sites')
export class SitesProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({ summary: '현장 목록 (?keyword= &searchField=siteCode|siteName|orderer)' })
  @Get()
  list(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/sites`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '현장 상세 — 라인·직무별 필수서류 포함',
    description: '화면이 한 폼이라 따로 부르게 하지 않는다.',
  })
  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/sites/${id}`,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '라인 목록 — 진단 등록 2단계' })
  @Get(':id/lines')
  lines(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/sites/${id}/lines`,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '현장 등록 (owner/admin)' })
  @ApiBody({ type: CreateSiteDto })
  @Roles('owner', 'admin')
  @Post()
  create(@Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/sites`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '현장 수정 (owner/admin)' })
  @ApiBody({ type: UpdateSiteDto })
  @Roles('owner', 'admin')
  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'PATCH',
      url: `${CORE_URL()}/sites/${id}`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '현장 삭제 (owner/admin) — 진단 이력이 있으면 비활성화만 된다' })
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'DELETE',
      url: `${CORE_URL()}/sites/${id}`,
      headers: contextHeaders(req),
    });
  }
}

/**
 * 기술인 — `/search`가 `:id`보다 먼저 와야 한다.
 * 아래 두면 'search'가 id로 잡혀 404가 난다(실제로 밟은 함정).
 */
@ApiTags('engineers · 기술인')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('engineers')
export class EngineersProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({
    summary: '기술인 목록 (?siteId= &duty= &docStatus= &keyword= &searchField=)',
    description: '대시보드 제출서류 현황에서 `?docStatus=action`으로 넘어오는 동선을 지원한다.',
  })
  @Get()
  list(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/engineers`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '진단 등록 5단계 — 대상 기술인 검색 (?keyword= &contractorId=)',
    description: '하수급사를 지정하면 그 소속만 나온다 — 남의 업체 사람에게 감점을 줄 수 없어야 한다.',
  })
  @Get('search')
  search(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/engineers/search`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '기술인 상세 — 제출서류 + 서류상태 판정 근거 포함' })
  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/engineers/${id}`,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '기술인 등록 (owner/admin)' })
  @ApiBody({ type: CreateEngineerDto })
  @Roles('owner', 'admin')
  @Post()
  create(@Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/engineers`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '기술인 수정 (owner/admin)',
    description: '직무·현장·서류가 바뀌면 서류상태(🔴🟡🟢)를 서버가 다시 계산한다.',
  })
  @ApiBody({ type: UpdateEngineerDto })
  @Roles('owner', 'admin')
  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'PATCH',
      url: `${CORE_URL()}/engineers/${id}`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '기술인 삭제 (owner/admin) — 진단 이력이 있으면 퇴직 처리만 된다' })
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'DELETE',
      url: `${CORE_URL()}/engineers/${id}`,
      headers: contextHeaders(req),
    });
  }
}

// ── 고유 동작이 있는 리소스 ───────────────────────────────────────────────


@ApiTags('evaluations · 평가표(진단 항목 마스터)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('evaluations')
export class EvaluationsProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({ summary: '평가표 목록 (?pointType=plus|minus)' })
  @Get()
  list(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/evaluations`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '평가표 상세 — 분류·항목까지 한 번에' })
  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/evaluations/${id}`,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '평가표 등록 (owner/admin)' })
  @ApiBody({ type: CreateEvaluationDto })
  @Roles('owner', 'admin')
  @Post()
  create(@Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/evaluations`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '평가표 수정 (owner/admin)' })
  @ApiBody({ type: UpdateEvaluationDto })
  @Roles('owner', 'admin')
  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'PATCH',
      url: `${CORE_URL()}/evaluations/${id}`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '분류·항목 통째로 교체 (owner/admin)',
    description:
      '화면이 40행을 한 번에 보낸다. 행마다 PATCH를 날리면 중간 실패 시 반만 저장된 표가 남는다.',
  })
  @ApiBody({ type: SaveEvaluationItemsDto })
  @Roles('owner', 'admin')
  @Put(':id/items')
  saveItems(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'PUT',
      url: `${CORE_URL()}/evaluations/${id}/items`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '평가표 삭제 (owner/admin)',
    description: '현장에 배정된 표는 409 — 지우면 그 현장의 진단 등록이 항목을 못 찾는다.',
  })
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'DELETE',
      url: `${CORE_URL()}/evaluations/${id}`,
      headers: contextHeaders(req),
    });
  }
}

@ApiTags('diagnostics · 진단(가점·감점)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('diagnostics')
export class DiagnosticsProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({ summary: '진단 목록 (?point=deducted|increase &approval= &siteId= &quarter=)' })
  @Get()
  list(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/diagnostics`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '등록 3단계 — 현장·구분에 맞는 분류 (?siteId=&evlStatus=)',
    description: '현장에 배정된 진단표에서만 뽑는다. 다른 현장 항목이 섞이면 안 된다.',
  })
  @Get('lookup/classes')
  classes(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/diagnostics/lookup/classes`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '등록 4단계 — 분류의 항목·배점 (?classId=)' })
  @Get('lookup/items')
  items(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/diagnostics/lookup/items`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '진단 상세 — 승인 이력 포함' })
  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/diagnostics/${id}`,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '진단 등록 (현장 담당자 포함)',
    description: '⚠️ 점수는 받지 않는다 — 항목 배점 × 건수로 서버가 계산한다.',
  })
  @ApiBody({ type: CreateDiagnosticDto })
  @Roles('owner', 'admin', 'member')
  @Post()
  create(@Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/diagnostics`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '진단 수정 — 승인된 건은 수정 불가 (409)' })
  @ApiBody({ type: UpdateDiagnosticDto })
  @Roles('owner', 'admin', 'member')
  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'PATCH',
      url: `${CORE_URL()}/diagnostics/${id}`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '승인 · 반려 · 확정 (owner/admin)',
    description: '점수 확정은 관리자만. **반려는 사유가 필수다.**',
  })
  @ApiBody({ type: DecideDiagnosticDto })
  @Roles('owner', 'admin')
  @Post(':id/decision')
  decide(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/diagnostics/${id}/decision`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '진단 삭제 — 승인된 건은 삭제 불가 (409)' })
  @Roles('owner', 'admin', 'member')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'DELETE',
      url: `${CORE_URL()}/diagnostics/${id}`,
      headers: contextHeaders(req),
    });
  }
}

@ApiTags('attendances · 출역현황')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('attendances')
export class AttendancesProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({ summary: '출역 목록 (?siteId= &from= &to=)' })
  @Get()
  list(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/attendances`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '하루치 3구분 저장 (현장 담당자 포함)',
    description: '같은 날·같은 현장 재입력은 새 행이 아니라 **정정**이다(upsert).',
  })
  @ApiBody({ type: SaveAttendanceDto })
  @Roles('owner', 'admin', 'member')
  @Post()
  save(@Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/attendances`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '출역 기록 상세' })
  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/attendances/${id}`,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '출역 기록 삭제 (owner/admin)' })
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'DELETE',
      url: `${CORE_URL()}/attendances/${id}`,
      headers: contextHeaders(req),
    });
  }
}

@ApiTags('committees · 산업안전보건위원회')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('committees')
export class CommitteesProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({ summary: '위원회 실적 목록 (?siteId= &year=)' })
  @Get()
  list(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/committees`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '분기 실적 저장 (owner/admin) — 처리 ≤ 의결' })
  @ApiBody({ type: SaveCommitteeDto })
  @Roles('owner', 'admin')
  @Post()
  save(@Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/committees`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '위원회 기록 삭제 (owner/admin)' })
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'DELETE',
      url: `${CORE_URL()}/committees/${id}`,
      headers: contextHeaders(req),
    });
  }
}

@ApiTags('health-records · 보건관리')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('health-records')
export class HealthRecordsProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({ summary: '보건 집계 목록 (?siteId= &year=)' })
  @Get()
  list(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/health-records`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '분기 집계 저장 (owner/admin)',
    description: '⚠️ 개인 건강정보는 받지 않는다 — 머릿수만 저장한다.',
  })
  @ApiBody({ type: SaveHealthDto })
  @Roles('owner', 'admin')
  @Post()
  save(@Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/health-records`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '보건 기록 삭제 (owner/admin)' })
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'DELETE',
      url: `${CORE_URL()}/health-records/${id}`,
      headers: contextHeaders(req),
    });
  }
}

@ApiTags('vocs · VOC')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('vocs')
export class VocsProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({ summary: 'VOC 목록 (?status= &category=)' })
  @Get()
  list(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/vocs`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: 'VOC 상세 — 처리 스레드 포함' })
  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/vocs/${id}`,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: 'VOC 등록 — 건의는 누구나 올린다' })
  @ApiBody({ type: CreateVocDto })
  @Roles('owner', 'admin', 'member')
  @Post()
  create(@Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/vocs`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '답변 + 상태 변경 (owner/admin)',
    description: '분리하지 않는다 — 왜 종료됐는지 아무도 모르는 VOC를 막는다.',
  })
  @ApiBody({ type: ReplyVocDto })
  @Roles('owner', 'admin')
  @Post(':id/replies')
  reply(@Param('id') id: string, @Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/vocs/${id}/replies`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: 'VOC 삭제 (owner/admin)' })
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'DELETE',
      url: `${CORE_URL()}/vocs/${id}`,
      headers: contextHeaders(req),
    });
  }
}

/**
 * ── 대시보드 ──────────────────────────────────────────────────────────────
 * **역할이 아니라 소속으로 갈린다** — 원본 가디언과 같은 방식이다.
 * 관리자는 전 현장, 원도급사는 자기 현장, 하수급사는 자기 업체, 기술인은 본인.
 *
 * 그래서 게이트웨이에서 역할로 막지 않는다. 하수급사 계정에 어떤 역할이 붙어 있든
 * **볼 수 있는 범위는 소속이 정한다.** 판정은 core의 `PrincipalService`가 한다 —
 * 소속을 아는 건 도메인이고, 게이트웨이는 업체·기술인 테이블을 모른다.
 *
 * 소속이 안 맞으면 core가 403(DASHBOARD_NOT_ALLOWED),
 * 계정에 소속이 없으면 403(PRINCIPAL_NOT_LINKED)을 준다.
 */
@ApiTags('dashboard · 대시보드')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('dashboard')
export class DashboardProxyController {
  constructor(private readonly http: HttpService) {}

  @Get('home')
  home(@Req() req: any) {
    return this.proxy('home', {}, req);
  }

  @ApiOperation({
    summary: '원도급사 대시보드 (?siteId= &year= &quarter=)',
    description:
      '화면 한 장이 한 번의 호출로 필요한 걸 다 받는다. **소속에 따라 범위가 자동으로 좁혀진다** — 관리자=전 현장, 원도급사=자기 현장. 하수급사·기술인은 403.',
  })
  @Get('above')
  above(@Query() query: Record<string, string>, @Req() req: any) {
    return this.proxy('above', query, req);
  }

  @ApiOperation({
    summary: '하수급사 대시보드',
    description: '하수급사 계정은 자기 업체 기준으로 좁혀진다. 기술인은 403.',
  })
  @Get('under')
  under(@Query() query: Record<string, string>, @Req() req: any) {
    return this.proxy('under', query, req);
  }

  @ApiOperation({
    summary: '기술인 대시보드',
    description: '기술인 계정은 본인 것만 보인다.',
  })
  @Get('engineer')
  engineer(@Query() query: Record<string, string>, @Req() req: any) {
    return this.proxy('engineer', query, req);
  }

  private proxy(kind: string, params: Record<string, string>, req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/dashboard/${kind}`,
      params,
      headers: contextHeaders(req),
    });
  }
}
