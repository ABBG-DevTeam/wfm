import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { EvlStatus } from '@app/contracts';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { DiagnosticsService } from './diagnostics.service';
import {
  CreateDiagnosticDto, DecideDiagnosticDto, ListDiagnosticsQuery, UpdateDiagnosticDto,
} from './diagnostics.dto';

@Controller('diagnostics')
export class DiagnosticsController {
  constructor(private readonly service: DiagnosticsService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListDiagnosticsQuery) {
    return this.service.list(ctx, q);
  }

  /**
   * ── 등록 화면의 연쇄 조회 ──
   * `:id`보다 위에 둔다 (아래 두면 'lookup'이 id로 잡힌다).
   * 1·2단계(현장·라인)는 sites 쪽에 이미 있어 여기서 중복하지 않는다.
   */
  @Get('lookup/classes')
  classes(
    @Ctx() ctx: TenantCtx,
    @Query('siteId') siteId: string,
    @Query('evlStatus') evlStatus: EvlStatus,
  ) {
    return this.service.lookupClasses(ctx, siteId, evlStatus);
  }

  @Get('lookup/items')
  items(@Ctx() ctx: TenantCtx, @Query('classId') classId: string) {
    return this.service.lookupItems(ctx, classId);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.get(ctx, id);
  }

  @Post()
  create(@Ctx() ctx: TenantCtx, @Body() dto: CreateDiagnosticDto) {
    return this.service.create(ctx, dto);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: UpdateDiagnosticDto) {
    return this.service.update(ctx, id, dto);
  }

  /** 승인 · 반려 · 확정 */
  @Post(':id/decision')
  decide(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: DecideDiagnosticDto) {
    return this.service.decide(ctx, id, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.remove(ctx, id);
  }
}
