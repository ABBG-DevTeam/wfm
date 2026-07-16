import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { ToInt } from '../query.util';

/**
 * 대시보드 조회 조건 — 컨텍스트바(현장 · 분기)가 그대로 넘어온다.
 * 셋 다 선택이다: 없으면 **올해 이번 분기 · 전 현장**을 본다.
 */
export class DashboardQuery {
  @IsOptional() @IsUUID()
  siteId?: string;

  @IsOptional() @IsUUID()
  lineId?: string;

  @IsOptional() @ToInt() @IsInt() @Min(2000) @Max(2100)
  year?: number;

  @IsOptional() @ToInt() @IsInt() @Min(1) @Max(4)
  quarter?: number;

  /** 기술인 대시보드에서 개인 한 명을 열 때 — 있으면 그 사람의 프로필·점수·분기추이를 준다 */
  @IsOptional() @IsUUID()
  engineerId?: string;
}
