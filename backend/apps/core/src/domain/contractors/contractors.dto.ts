import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional,
  IsString, IsUUID, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { CONTRACTOR_TYPES, type ContractorType } from '@app/contracts';
import { PageQuery } from '../pagination';
import { ToBoolean } from '../query.util';

export class ListContractorsQuery extends PageQuery {
  @IsOptional()
  @IsIn(CONTRACTOR_TYPES)
  type?: ContractorType;

  /** 이 현장에 투입된 업체만 — 컨텍스트바에서 현장을 고르면 걸린다 */
  @IsOptional()
  @IsUUID()
  siteId?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;
}

/** 현장 투입 한 줄 (업체 등록 화면에서 현장을 여러 개 붙인다) */
export class ContractorSiteDto {
  @IsUUID()
  siteId: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  scope?: string;
}

class ContractorBaseDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(50) representative?: string;
  @IsOptional() @IsString() @MaxLength(50) phone?: string;
  @IsOptional() @IsString() @MaxLength(200) email?: string;
  @IsOptional() @IsString() @MaxLength(100) loginId?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsString() @MaxLength(20) zipcode?: string;
  @IsOptional() @IsString() @MaxLength(300) addr1?: string;
  @IsOptional() @IsString() @MaxLength(300) addr2?: string;
  @IsOptional() @IsString() @MaxLength(300) slogan?: string;
  @IsOptional() @IsString() @MaxLength(300) process?: string;

  // ── 연간 목표 (대시보드 위험경보 위젯의 분모) ──
  @IsOptional() @IsInt() @Min(0) noAccidentTarget?: number;
  @IsOptional() @IsInt() @Min(0) accidentTarget?: number;
  @IsOptional() @IsInt() @Min(0) lawsTarget?: number;
  @IsOptional() @IsInt() @Min(0) etcTarget?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ContractorSiteDto)
  sites?: ContractorSiteDto[];
}

export class CreateContractorDto extends ContractorBaseDto {
  @IsIn(CONTRACTOR_TYPES)
  type: ContractorType;

  @IsString() @MaxLength(200)
  declare name: string;

  @IsString() @MaxLength(20)
  businessNo: string;
}

export class UpdateContractorDto extends ContractorBaseDto {
  @IsOptional() @IsString() @MaxLength(20) businessNo?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}
