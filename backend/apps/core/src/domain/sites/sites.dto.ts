import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DOCUMENT_VALIDITIES, DUTIES, type DocumentValidity, type Duty } from '@app/contracts';
import { PageQuery } from '../pagination';
import { ToBoolean } from '../query.util';

export class ListSitesQuery extends PageQuery {
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsUUID()
  aboveContractorId?: string;
}

/** 현장의 라인(공구) 한 줄 */
export class SiteLineDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsString()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

/**
 * 직무별 필수서류 한 줄.
 * 이 정의가 기술인 서류상태(🔴🟡🟢)의 기준이 된다 — 추가하면 그 직무 기술인이 전원 🔴가 된다.
 */
export class SiteRequiredDocDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsIn(DUTIES)
  duty: Duty;

  @IsString()
  @MaxLength(200)
  docName: string;

  @IsIn(DOCUMENT_VALIDITIES)
  validity: DocumentValidity;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  renewalWindowDays?: number;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

class SiteBaseDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  orderer?: string;

  @IsOptional()
  @IsUUID()
  aboveContractorId?: string;

  /** 배정 진단표 — 이 현장의 진단 항목이 여기서 나온다 */
  @IsOptional()
  @IsUUID()
  evaluationPlusId?: string;

  @IsOptional()
  @IsUUID()
  evaluationMinusId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  overview?: string;

  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  zipcode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  addr1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  addr2?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  machineTarget?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  noAccidentTarget?: number;

  @IsOptional()
  @IsDateString()
  noAccidentSince?: string;

  /** 라인·필수서류는 현장 저장과 한 번에 온다 (화면이 한 폼이다) */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SiteLineDto)
  lines?: SiteLineDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SiteRequiredDocDto)
  requiredDocs?: SiteRequiredDocDto[];
}

export class CreateSiteDto extends SiteBaseDto {
  @IsString()
  @MaxLength(50)
  code: string;

  @IsString()
  @MaxLength(200)
  declare name: string;

  @IsDateString()
  declare startDate: string;
}

export class UpdateSiteDto extends SiteBaseDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  code?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
