import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsUUID, Min, ValidateNested,
} from 'class-validator';
import { ATTENDANCE_GROUPS, type AttendanceGroup } from '@app/contracts';
import { PageQuery } from '../pagination';

export class ListAttendancesQuery extends PageQuery {
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @IsIn(ATTENDANCE_GROUPS) group?: AttendanceGroup;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

/** 구분 한 줄 (근로자/관리자/기술인 각 1행) */
export class AttendanceRowDto {
  @IsIn(ATTENDANCE_GROUPS) group: AttendanceGroup;

  // ── 총원 구성 ──
  @IsOptional() @IsInt() @Min(0) male?: number;
  @IsOptional() @IsInt() @Min(0) female?: number;
  @IsOptional() @IsInt() @Min(0) other?: number;

  // ── 부분집합 (합계에 더하지 않는다 — 중복 가능) ──
  @IsOptional() @IsInt() @Min(0) foreigner?: number;
  @IsOptional() @IsInt() @Min(0) elderly?: number;
  @IsOptional() @IsInt() @Min(0) newcomer?: number;
}

/**
 * 하루치를 3구분 통째로 받는다 — 화면이 한 폼에 3행을 놓고 한 번에 저장한다.
 * 행마다 따로 저장하면 근로자만 저장되고 기술인이 빠진 반쪽 데이터가 남는다.
 */
export class SaveAttendanceDto {
  @IsUUID() siteId: string;
  @IsDateString() workDate: string;

  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => AttendanceRowDto)
  rows: AttendanceRowDto[];
}
