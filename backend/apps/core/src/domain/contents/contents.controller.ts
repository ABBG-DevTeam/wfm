import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { ContentsService } from './contents.service';
import {
  CreateNoticeDto, CreateReferenceDto, CreateVocDto,
  ListNoticesQuery, ListReferencesQuery, ListVocsQuery,
  ReplyVocDto, SaveNoticeDto, SaveReferenceDto,
} from './contents.dto';

/** 공지사항 — 하수급사/기술인 대상은 `?target=`으로 가른다 */
@Controller('notices')
export class NoticesController {
  constructor(private readonly service: ContentsService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListNoticesQuery) {
    return this.service.listNotices(ctx, q);
  }

  /** 대시보드 실시간 공지 — `:id`보다 위 */
  @Get('recent')
  recent(@Ctx() ctx: TenantCtx) {
    return this.service.recentNotices(ctx);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.getNotice(ctx, id);
  }

  @Post()
  create(@Ctx() ctx: TenantCtx, @Body() dto: CreateNoticeDto) {
    return this.service.createNotice(ctx, dto);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: SaveNoticeDto) {
    return this.service.updateNotice(ctx, id, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.removeNotice(ctx, id);
  }
}

@Controller('references')
export class ReferencesController {
  constructor(private readonly service: ContentsService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListReferencesQuery) {
    return this.service.listReferences(ctx, q);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.getReference(ctx, id);
  }

  @Post()
  create(@Ctx() ctx: TenantCtx, @Body() dto: CreateReferenceDto) {
    return this.service.createReference(ctx, dto);
  }

  @Patch(':id')
  update(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: SaveReferenceDto) {
    return this.service.updateReference(ctx, id, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.removeReference(ctx, id);
  }
}

@Controller('vocs')
export class VocsController {
  constructor(private readonly service: ContentsService) {}

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() q: ListVocsQuery) {
    return this.service.listVocs(ctx, q);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.getVoc(ctx, id);
  }

  @Post()
  create(@Ctx() ctx: TenantCtx, @Body() dto: CreateVocDto) {
    return this.service.createVoc(ctx, dto);
  }

  /** 답변 + 상태 변경 (분리하지 않는다 — 사유 없는 종료를 막는다) */
  @Post(':id/replies')
  reply(@Ctx() ctx: TenantCtx, @Param('id') id: string, @Body() dto: ReplyVocDto) {
    return this.service.replyVoc(ctx, id, dto);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id') id: string) {
    return this.service.removeVoc(ctx, id);
  }
}
