import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { forward } from './forward.util';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { CORE_URL, contextHeaders } from './proxy.base';
import { CreateAttachmentDto } from './domain.dto';

/**
 * 파일 업로드/다운로드 URL 발급.
 *
 * 파일 바이트는 **이 서버를 거치지 않는다** — 클라이언트가 발급받은 presigned URL로
 * 스토리지에 직접 올린다. 게이트웨이는 URL만 중계하므로 대용량 업로드에도 메모리를 안 먹는다.
 *
 * 업로드 흐름:
 *   1. GET  /files/upload-url?category=inspection&extension=jpg  → { uploadUrl, objectKey }
 *   2. PUT  <uploadUrl>  (클라이언트 → 스토리지 직접, 서버 미경유)
 *   3. POST /attachments { ownerType, ownerId, objectKey, fileName }  → 확정
 */
@ApiTags('files · 파일')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('files')
export class FilesProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({
    summary: '업로드용 presigned URL 발급 (?category &extension)',
    description:
      'category: inspection · near-miss · education · document · etc / extension: jpg, png, pdf …\n' +
      '발급된 URL로 직접 PUT한 뒤 objectKey를 POST /attachments에 넘겨 확정한다. 유효시간 5분.',
  })
  @Get('upload-url')
  uploadUrl(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/files/upload-url`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({
    summary: '다운로드용 presigned URL 발급 (?objectKey)',
    description: '비공개 버킷의 파일을 한시적으로 열어 준다. 유효시간 5분.',
  })
  @Get('download-url')
  downloadUrl(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/files/download-url`,
      params: query,
      headers: contextHeaders(req),
    });
  }
}

/** 업로드된 파일을 점검·아차사고·교육·현장에 붙인다. */
@ApiTags('attachments · 첨부파일')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('attachments')
export class AttachmentsProxyController {
  constructor(private readonly http: HttpService) {}

  @ApiOperation({
    summary: '첨부 확정 (업로드 완료 후 호출)',
    description: 'temp 버킷의 파일을 영구 버킷으로 옮기고 대상에 연결한다.',
  })
  @ApiBody({ type: CreateAttachmentDto })
  @Post()
  attach(@Body() body: Record<string, unknown>, @Req() req: any) {
    return forward(this.http, {
      method: 'POST',
      url: `${CORE_URL()}/attachments`,
      data: body,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '대상의 첨부 목록 (?ownerType &ownerId)' })
  @Get()
  list(@Query() query: Record<string, string>, @Req() req: any) {
    return forward(this.http, {
      method: 'GET',
      url: `${CORE_URL()}/attachments`,
      params: query,
      headers: contextHeaders(req),
    });
  }

  @ApiOperation({ summary: '첨부 삭제 (DB 행 + 스토리지 오브젝트)' })
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return forward(this.http, {
      method: 'DELETE',
      url: `${CORE_URL()}/attachments/${id}`,
      headers: contextHeaders(req),
    });
  }
}
