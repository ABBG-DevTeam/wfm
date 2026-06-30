import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { SitesService } from './sites.service';
import { CreateSiteDto, ListSitesQuery, UpdateSiteDto } from './sites.dto';

@Controller('sites')
export class SitesController {
  constructor(private readonly service: SitesService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListSitesQuery) {
    return this.service.list(ctx, q);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.get(ctx, id);
  }

  /** 라인 목록 — 진단 등록 2단계 */
  @Get(':id/lines')
  lines(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.listLines(ctx, id);
  }

  @Post()
  create(@Ctx() ctx: TenantCtx, @Body() dto: CreateSiteDto) {
    return this.service.create(ctx, dto);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: UpdateSiteDto) {
    return this.service.update(ctx, id, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.remove(ctx, id);
  }
}
