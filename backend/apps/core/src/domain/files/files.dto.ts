import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ATTACHMENT_OWNER_TYPES,
  UPLOAD_CATEGORIES,
  type AttachmentOwnerType,
  type UploadCategory,
} from '@app/contracts';
import { ToInt } from '../query.util';

export class UploadUrlQuery {
  @IsIn(UPLOAD_CATEGORIES as unknown as string[])
  category: UploadCategory;

  /** 확장자만. 경로 문자가 섞이면 오브젝트 키가 오염되므로 영숫자만 허용한다. */
  @IsString()
  @Matches(/^[a-zA-Z0-9]{1,8}$/, { message: 'extension은 영문·숫자 1~8자여야 합니다.' })
  extension: string;
}

export class DownloadUrlQuery {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  objectKey: string;
}

/** 업로드가 끝난 파일을 대상(점검·아차사고 등)에 붙인다. */
export class CreateAttachmentDto {
  @IsIn(ATTACHMENT_OWNER_TYPES as unknown as string[])
  ownerType: AttachmentOwnerType;

  @IsUUID()
  ownerId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  objectKey: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contentType?: string;

  @IsOptional()
  @ToInt()
  @IsInt()
  @Min(0)
  @Max(1024 * 1024 * 1024) // 1GB — 그 이상은 안전서류·사진 용도를 벗어난다
  fileSize?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  caption?: string;
}

export class ListAttachmentsQuery {
  @IsIn(ATTACHMENT_OWNER_TYPES as unknown as string[])
  ownerType: AttachmentOwnerType;

  @IsUUID()
  ownerId: string;
}
