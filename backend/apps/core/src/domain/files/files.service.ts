import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException, FileService, RESPONSE_CODE } from '@app/common';
import { Attachment } from '../../entities/attachment.entity';
import type { TenantCtx } from '../../tenant/tenant.decorator';
import { masterScope } from '../access-policy';
import {
  CreateAttachmentDto,
  DownloadUrlQuery,
  ListAttachmentsQuery,
  UploadUrlQuery,
} from './files.dto';

/**
 * 파일 업로드/첨부.
 *
 * 흐름: `GET /files/upload-url` → 클라이언트가 스토리지에 직접 PUT → `POST /attachments`로 확정.
 * 마지막 단계에서 temp → 영구 버킷으로 옮기므로, **등록하지 않은 파일은 영구 버킷에 남지 않는다.**
 */
@Injectable()
export class FilesService {
  constructor(
    @InjectRepository(Attachment) private readonly attachments: Repository<Attachment>,
    private readonly files: FileService,
  ) {}

  createUploadUrl(query: UploadUrlQuery) {
    return this.files.createUploadUrl(query.category, query.extension);
  }

  createDownloadUrl(query: DownloadUrlQuery) {
    return this.files.createDownloadUrl(query.objectKey);
  }

  /** 업로드된 파일을 대상에 붙인다(확정). 실패하면 DB에도 안 남는다. */
  async attach(ctx: TenantCtx, dto: CreateAttachmentDto) {
    // 먼저 스토리지에서 확정한다 — DB에 먼저 쓰면 파일 이동 실패 시 깨진 참조가 남는다.
    await this.files.commit([dto.objectKey]);

    const saved = await this.attachments.save(
      this.attachments.create({
        tenantId: ctx.orgId,
        ownerType: dto.ownerType,
        ownerId: dto.ownerId,
        objectKey: dto.objectKey,
        fileName: dto.fileName,
        contentType: dto.contentType ?? null,
        fileSize: dto.fileSize !== undefined ? String(dto.fileSize) : null,
        caption: dto.caption ?? null,
        createdBy: ctx.userId,
      }),
    );
    return this.withUrl(saved);
  }

  /** 대상에 붙은 첨부 목록. 공개 버킷이면 정적 URL을 함께 준다. */
  async list(ctx: TenantCtx, query: ListAttachmentsQuery) {
    const rows = await this.attachments.find({
      where: { ...masterScope(ctx), ownerType: query.ownerType, ownerId: query.ownerId },
      order: { createdAt: 'ASC' },
    });
    return rows.map((row) => this.withUrl(row));
  }

  /** 첨부 삭제 — DB 행과 스토리지 오브젝트를 함께 지운다. */
  async remove(ctx: TenantCtx, id: string) {
    const found = await this.attachments.findOne({ where: { ...masterScope(ctx), id } });
    if (!found) throw AppException.notFound(RESPONSE_CODE.ATTACHMENT_NOT_FOUND);

    await this.attachments.remove(found);
    // 스토리지 삭제가 실패해도 DB는 이미 지웠다 — 고아 오브젝트는 수명주기 규칙이 정리한다.
    // 반대로 하면(스토리지 먼저) 실패 시 DB에 깨진 참조가 남아 화면이 깨진다.
    await this.files.remove([found.objectKey]).catch(() => undefined);
    return { removed: true };
  }

  private withUrl(row: Attachment) {
    return { ...row, url: this.files.publicUrl(row.objectKey) };
  }
}
