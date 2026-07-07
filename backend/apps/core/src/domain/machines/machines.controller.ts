import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { MachinesService } from './machines.service';
import { CreateMachineDto, ListMachinesQuery, UpdateMachineDto } from './machines.dto';

@Controller('machines')
export class MachinesController {
  constructor(private readonly service: MachinesService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListMachinesQuery) {
    return this.service.list(ctx, q);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.get(ctx, id);
  }

  @Post()
  create(@Ctx() ctx: TenantCtx, @Body() dto: CreateMachineDto) {
    return this.service.create(ctx, dto);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: UpdateMachineDto) {
    return this.service.update(ctx, id, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.remove(ctx, id);
  }
}
