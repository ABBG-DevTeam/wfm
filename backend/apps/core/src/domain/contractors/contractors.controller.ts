import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { ContractorsService } from './contractors.service';
import { CreateContractorDto, ListContractorsQuery, UpdateContractorDto } from './contractors.dto';

@Controller('contractors')
export class ContractorsController {
  constructor(private readonly service: ContractorsService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListContractorsQuery) {
    return this.service.list(ctx, q);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.get(ctx, id);
  }

  @Post()
  create(@Ctx() ctx: TenantCtx, @Body() dto: CreateContractorDto) {
    return this.service.create(ctx, dto);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: UpdateContractorDto) {
    return this.service.update(ctx, id, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.remove(ctx, id);
  }
}
