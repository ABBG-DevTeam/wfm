import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { HealthRecordsService } from './health-records.service';
import { ListHealthQuery, SaveHealthDto } from './health-records.dto';

@Controller('health-records')
export class HealthRecordsController {
  constructor(private readonly service: HealthRecordsService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListHealthQuery) {
    return this.service.list(ctx, q);
  }

  @Post()
  save(@Ctx() ctx: TenantCtx, @Body() dto: SaveHealthDto) {
    return this.service.save(ctx, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.remove(ctx, id);
  }
}
