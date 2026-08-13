import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PageQuery } from '../pagination';
import { ToInt } from '../query.util';

export class ListHealthQuery extends PageQuery {
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @ToInt() @IsInt() year?: number;
}

/**
 * 보건 분기 집계.
 * ⚠️ **개인 건강정보는 받지 않는다** — 민감정보는 보관 근거와 접근통제 요건이 다르고,
 * 화면이 요구하는 건 머릿수뿐이다(엔티티 주석 참고).
 */
export class SaveHealthDto {
  @IsUUID() siteId: string;
  @IsInt() @Min(2000) @Max(2100) year: number;
  @IsInt() @Min(1) @Max(4) quarter: number;

  @IsOptional() @IsInt() @Min(0) focusCount?: number;
  @IsOptional() @IsInt() @Min(0) cardioHighCount?: number;
  @IsOptional() @IsInt() @Min(0) findingCount?: number;
  @IsOptional() @IsInt() @Min(0) targetCount?: number;
  @IsOptional() @IsInt() @Min(0) examinedCount?: number;
}
