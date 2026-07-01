import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { AttendancesService } from './attendances.service';
import { ListAttendancesQuery, SaveAttendanceDto } from './attendances.dto';

@Controller('attendances')
export class AttendancesController {
  constructor(private readonly service: AttendancesService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListAttendancesQuery) {
    return this.service.list(ctx, q);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.get(ctx, id);
  }

  /** 하루치 3구분 upsert — 같은 날 재입력은 새 행이 아니라 정정이다 */
  @Post()
  save(@Ctx() ctx: TenantCtx, @Body() dto: SaveAttendanceDto) {
    return this.service.save(ctx, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.remove(ctx, id);
  }
}
