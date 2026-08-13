import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { CommitteesService } from './committees.service';
import { ListCommitteesQuery, SaveCommitteeDto } from './committees.dto';

@Controller('committees')
export class CommitteesController {
  constructor(private readonly service: CommitteesService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListCommitteesQuery) {
    return this.service.list(ctx, q);
  }

  @Post()
  save(@Ctx() ctx: TenantCtx, @Body() dto: SaveCommitteeDto) {
    return this.service.save(ctx, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.remove(ctx, id);
  }
}
