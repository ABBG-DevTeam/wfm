import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsDateString, IsIn, IsOptional, IsString, IsUUID,
  MaxLength, ValidateNested,
} from 'class-validator';
import {
  DOC_STATUSES, DUTIES, NATIONALITIES, POSITIONS, VISA_STATUSES, WORK_STATUSES,
  type DocStatus, type Duty, type Nationality, type Position, type VisaStatus, type WorkStatus,
} from '@app/contracts';
import { PageQuery } from '../pagination';

export class ListEngineersQuery extends PageQuery {
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @IsUUID() contractorId?: string;
  @IsOptional() @IsIn(NATIONALITIES) nationality?: Nationality;
  @IsOptional() @IsIn(POSITIONS) position?: Position;
  @IsOptional() @IsIn(DUTIES) duty?: Duty;
  /** 대시보드 제출서류 현황에서 넘어오는 필터 (원본과 같은 동선) */
  @IsOptional() @IsIn(DOC_STATUSES) docStatus?: DocStatus;
  @IsOptional() @IsIn(WORK_STATUSES) workStatus?: WorkStatus;
}

/** 제출서류 한 건 */
export class EngineerDocumentDto {
  @IsOptional() @IsUUID() id?: string;
  /** 어느 필수서류 항목을 충족하는가 */
  @IsOptional() @IsUUID() requiredDocId?: string;
  @IsString() @MaxLength(200) docName: string;
  @IsOptional() @IsDateString() issuedAt?: string;
  /**
   * 만료일. 보내지 않으면 발급일 + 현장 정의의 유효기간으로 **서버가 계산한다**.
   * 클라이언트 계산을 믿지 않는 이유: 만료일이 곧 현장 출입 자격이다.
   */
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsString() @MaxLength(500) objectKey?: string;
  @IsOptional() @IsString() @MaxLength(300) fileName?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

class EngineerBaseDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(100) nameEn?: string;
  @IsOptional() @IsIn(NATIONALITIES) nationality?: Nationality;
  @IsOptional() @IsIn(VISA_STATUSES) visa?: VisaStatus;
  @IsOptional() @IsString() @MaxLength(10) gender?: string;
  @IsOptional() @IsDateString() birthDate?: string;
  @IsOptional() @IsString() @MaxLength(50) phone?: string;
  @IsOptional() @IsString() @MaxLength(10) bloodRh?: string;
  @IsOptional() @IsString() @MaxLength(10) bloodType?: string;

  @IsOptional() @IsUUID() contractorId?: string;
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @IsIn(POSITIONS) position?: Position;
  @IsOptional() @IsIn(DUTIES) duty?: Duty;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsIn(WORK_STATUSES) workStatus?: WorkStatus;

  @IsOptional() @IsString() @MaxLength(100) loginId?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsString() @MaxLength(20) zipcode?: string;
  @IsOptional() @IsString() @MaxLength(300) addr1?: string;
  @IsOptional() @IsString() @MaxLength(300) addr2?: string;
  @IsOptional() @IsString() @MaxLength(50) interviewStatus?: string;
  @IsOptional() @IsString() @MaxLength(50) healthStatus?: string;
  @IsOptional() @IsString() @MaxLength(500) photoKey?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => EngineerDocumentDto)
  documents?: EngineerDocumentDto[];
}

export class CreateEngineerDto extends EngineerBaseDto {
  @IsString() @MaxLength(100)
  declare name: string;
}

export class UpdateEngineerDto extends EngineerBaseDto {}
