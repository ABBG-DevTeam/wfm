import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { EvaluationsService } from './evaluations.service';
import {
  CreateEvaluationDto,
  ListEvaluationsQuery,
  SaveEvaluationItemsDto,
  UpdateEvaluationDto,
} from './evaluations.dto';

@Controller('evaluations')
export class EvaluationsController {
  constructor(private readonly service: EvaluationsService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListEvaluationsQuery) {
    return this.service.list(ctx, q);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.get(ctx, id);
  }

  @Post()
  create(@Ctx() ctx: TenantCtx, @Body() dto: CreateEvaluationDto) {
    return this.service.create(ctx, dto);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: UpdateEvaluationDto) {
    return this.service.update(ctx, id, dto);
  }

  /** 분류·항목 통째로 교체 — PATCH가 아니라 PUT인 이유는 부분 수정이 아니라서다 */
  @Put(':id/items')
  saveItems(
    @Ctx() ctx: TenantCtx,
    @Param('id') id: string,
    @Body() dto: SaveEvaluationItemsDto,
  ) {
    return this.service.saveItems(ctx, id, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.remove(ctx, id);
  }
}
