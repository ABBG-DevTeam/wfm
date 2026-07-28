import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Ctx, type TenantCtx } from '../../tenant/tenant.decorator';
import { FilesService } from './files.service';
import {
  CreateAttachmentDto,
  DownloadUrlQuery,
  ListAttachmentsQuery,
  UploadUrlQuery,
} from './files.dto';

/** 업로드/다운로드 URL 발급 — 파일 바이트는 서버를 거치지 않는다. */
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Get('upload-url')
  uploadUrl(@Ctx() _ctx: TenantCtx, @Query() query: UploadUrlQuery) {
    return this.files.createUploadUrl(query);
  }

  @Get('download-url')
  downloadUrl(@Ctx() _ctx: TenantCtx, @Query() query: DownloadUrlQuery) {
    return this.files.createDownloadUrl(query);
  }
}

/** 업로드된 파일을 점검·아차사고 등에 붙인다. */
@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly files: FilesService) {}

  @Post()
  attach(@Ctx() ctx: TenantCtx, @Body() dto: CreateAttachmentDto) {
    return this.files.attach(ctx, dto);
  }

  @Get()
  list(@Ctx() ctx: TenantCtx, @Query() query: ListAttachmentsQuery) {
    return this.files.list(ctx, query);
  }

  @Delete(':id')
  remove(@Ctx() ctx: TenantCtx, @Param('id', ParseUUIDPipe) id: string) {
    return this.files.remove(ctx, id);
  }
}
