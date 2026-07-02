import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { POINT_TYPES, type PointType } from '@app/contracts';
import { PageQuery } from '../pagination';

export class ListEvaluationsQuery extends PageQuery {
  @IsOptional()
  @IsIn(POINT_TYPES)
  pointType?: PointType;
}

export class CreateEvaluationDto {
  @IsString()
  @MaxLength(200)
  name: string;

  @IsIn(POINT_TYPES)
  pointType: PointType;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  itemCount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateEvaluationDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  itemCount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class EvaluationClassDto {
  /** 기존 분류를 수정할 때만. 없으면 새로 만든다. */
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  code?: string;

  @IsString()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

/**
 * 평가표 항목 한 행.
 * ⚠️ `point`는 **소수**다 (0.1 / 0.15 / 0.2 / 0.25). `@IsInt`를 쓰면 전부 400이 난다.
 * 소수 둘째 자리까지만 받는다 — 원본 배점이 두 자리라 그보다 잘게 쪼갤 이유가 없고,
 * 허용하면 0.333…이 들어와 합계가 안 맞는다.
 */
export class EvaluationItemDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsUUID()
  classId: string;

  @IsInt()
  @Min(1)
  no: number;

  @IsString()
  @MaxLength(300)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  detail?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  point: number;
}

/**
 * 평가표 항목 일괄 저장 — 화면이 40행을 한 번에 보낸다.
 * 행마다 PATCH를 날리면 40번의 왕복이 생기고, 중간에 실패하면 반만 저장된 표가 남는다.
 * 통째로 받아 한 트랜잭션에서 교체한다.
 */
export class SaveEvaluationItemsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => EvaluationClassDto)
  classes: EvaluationClassDto[];

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => EvaluationItemDto)
  items: EvaluationItemDto[];
}
