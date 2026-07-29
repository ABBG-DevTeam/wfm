import { IsBoolean, IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import {
  NOTICE_TARGETS, VOC_CATEGORIES, VOC_STATUSES,
  type NoticeTarget, type VocCategory, type VocStatus,
} from '@app/contracts';
import { PageQuery } from '../pagination';
import { ToBoolean } from '../query.util';

// ── 공지 ────────────────────────────────────────────────────────────────
export class ListNoticesQuery extends PageQuery {
  @IsOptional() @IsIn(NOTICE_TARGETS) target?: NoticeTarget;
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @ToBoolean() @IsBoolean() pinned?: boolean;
}

export class SaveNoticeDto {
  @IsOptional() @IsIn(NOTICE_TARGETS) target?: NoticeTarget;
  @IsOptional() @IsString() @MaxLength(300) subject?: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @IsBoolean() pinned?: boolean;
  @IsOptional() @IsDateString() writtenAt?: string;
}

export class CreateNoticeDto extends SaveNoticeDto {
  @IsIn(NOTICE_TARGETS) declare target: NoticeTarget;
  @IsString() @MaxLength(300) declare subject: string;
}

// ── 자료실 ──────────────────────────────────────────────────────────────
export class ListReferencesQuery extends PageQuery {
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @IsUUID() lineId?: string;
}

export class SaveReferenceDto {
  @IsOptional() @IsString() @MaxLength(300) subject?: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @IsUUID() lineId?: string;
  @IsOptional() @IsDateString() writtenAt?: string;
}

export class CreateReferenceDto extends SaveReferenceDto {
  @IsString() @MaxLength(300) declare subject: string;
}

// ── VOC ─────────────────────────────────────────────────────────────────
export class ListVocsQuery extends PageQuery {
  @IsOptional() @IsIn(VOC_STATUSES) status?: VocStatus;
  @IsOptional() @IsIn(VOC_CATEGORIES) category?: VocCategory;
  @IsOptional() @IsUUID() siteId?: string;
}

export class CreateVocDto {
  @IsIn(VOC_CATEGORIES) category: VocCategory;
  @IsString() @MaxLength(300) subject: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @IsString() @MaxLength(100) writerName?: string;
  @IsOptional() @IsString() @MaxLength(200) writerAffiliation?: string;
}

/**
 * VOC 처리 — 코멘트와 상태 변경을 **한 번에** 받는다.
 * 따로 두면 "종료했는데 왜 종료했는지 아무도 안 적은" 건이 생긴다.
 */
export class ReplyVocDto {
  @IsString() @MaxLength(2000) body: string;

  @IsOptional() @IsIn(VOC_STATUSES) status?: VocStatus;
}
