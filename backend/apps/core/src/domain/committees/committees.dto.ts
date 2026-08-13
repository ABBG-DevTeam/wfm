import { IsDateString, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { PageQuery } from '../pagination';
import { ToInt } from '../query.util';

export class ListCommitteesQuery extends PageQuery {
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @ToInt() @IsInt() year?: number;
}

/**
 * 분기 실적 한 건.
 * `processed <= resolutions`는 서비스가 막는다 — 처리가 의결보다 많으면
 * 처리율 100% 초과 그래프가 나온다.
 */
export class SaveCommitteeDto {
  @IsUUID() siteId: string;
  @IsInt() @Min(2000) @Max(2100) year: number;
  @IsInt() @Min(1) @Max(4) quarter: number;

  @IsOptional() @IsDateString() heldAt?: string;

  /** 참석률 % — 소수 한 자리까지 나온다 */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) attendanceRate?: number;

  @IsOptional() @IsInt() @Min(0) resolutions?: number;
  @IsOptional() @IsInt() @Min(0) processed?: number;
  @IsOptional() @IsString() note?: string;
}
