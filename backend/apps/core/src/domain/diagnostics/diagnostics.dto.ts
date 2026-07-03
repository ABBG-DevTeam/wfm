import {
  IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min,
} from 'class-validator';
import {
  APPROVAL_STATUSES, EVL_STATUSES, type ApprovalStatus, type EvlStatus,
} from '@app/contracts';
import { PageQuery } from '../pagination';
import { ToInt } from '../query.util';

export class ListDiagnosticsQuery extends PageQuery {
  /** 감점 화면인가 가점 화면인가 — 원본의 `?point=deducted|increase` */
  @IsOptional()
  @IsIn(['deducted', 'increase'])
  point?: 'deducted' | 'increase';

  @IsOptional() @IsIn(EVL_STATUSES) evlStatus?: EvlStatus;
  @IsOptional() @IsIn(APPROVAL_STATUSES) approval?: ApprovalStatus;
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @IsUUID() lineId?: string;
  @IsOptional() @IsUUID() contractorId?: string;
  @IsOptional() @IsUUID() engineerId?: string;

  @IsOptional() @ToInt() @IsInt() year?: number;
  @IsOptional() @ToInt() @IsInt() @Min(1) @Max(4) quarter?: number;

  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

/**
 * 진단 등록.
 * ⚠️ **점수는 받지 않는다.** 항목 배점 × 건수로 서버가 계산한다.
 * 클라이언트가 보낸 점수를 믿으면 배점표와 어긋난 점수가 쌓이고, 그걸로 사람 등급이 매겨진다.
 */
export class CreateDiagnosticDto {
  @IsIn(EVL_STATUSES) evlStatus: EvlStatus;

  @IsUUID() siteId: string;
  @IsOptional() @IsUUID() lineId?: string;
  @IsOptional() @IsUUID() aboveContractorId?: string;

  /** 대상 하수급사 — 업체 진단(COM_*)이면 필수 */
  @IsOptional() @IsUUID() contractorId?: string;
  /** 대상 기술인 — 개인 진단(IND_*)이면 필수 */
  @IsOptional() @IsUUID() engineerId?: string;

  @IsUUID() itemId: string;

  @IsInt() @Min(1) @Max(999)
  caseCount: number;

  @IsDateString() detectedAt: string;

  @IsOptional() @IsString() @MaxLength(200) place?: string;
  @IsOptional() @IsString() note?: string;
}

export class UpdateDiagnosticDto {
  @IsOptional() @IsUUID() lineId?: string;
  @IsOptional() @IsUUID() contractorId?: string;
  @IsOptional() @IsUUID() engineerId?: string;
  @IsOptional() @IsUUID() itemId?: string;
  @IsOptional() @IsInt() @Min(1) @Max(999) caseCount?: number;
  @IsOptional() @IsDateString() detectedAt?: string;
  @IsOptional() @IsString() @MaxLength(200) place?: string;
  @IsOptional() @IsString() note?: string;
}

/** 승인·반려. 반려는 사유가 **필수**다 — 사유 없는 반려는 분쟁을 만든다. */
export class DecideDiagnosticDto {
  @IsIn(['approved', 'rejected', 'confirmed'])
  status: 'approved' | 'rejected' | 'confirmed';

  @IsOptional() @IsString() @MaxLength(1000)
  reason?: string;
}
