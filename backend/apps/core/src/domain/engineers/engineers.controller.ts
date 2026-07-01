import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { EngineersService } from './engineers.service';
import { CreateEngineerDto, ListEngineersQuery, UpdateEngineerDto } from './engineers.dto';

@Controller('engineers')
export class EngineersController {
  constructor(private readonly service: EngineersService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListEngineersQuery) {
    return this.service.list(ctx, q);
  }

  /**
   * 진단 등록 5단계 — 대상 기술인 검색.
   * `:id`보다 **위에** 둬야 한다. 아래 두면 'search'가 id로 잡혀 404가 난다.
   */
  @Get('search')
  search(
    @Ctx() ctx: TenantCtx,
    @Query('keyword') keyword: string,
    @Query('contractorId') contractorId?: string,
  ) {
    return this.service.search(ctx, keyword ?? '', contractorId);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.get(ctx, id);
  }

  @Post()
  create(@Ctx() ctx: TenantCtx, @Body() dto: CreateEngineerDto) {
    return this.service.create(ctx, dto);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: UpdateEngineerDto) {
    return this.service.update(ctx, id, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.remove(ctx, id);
  }
}
