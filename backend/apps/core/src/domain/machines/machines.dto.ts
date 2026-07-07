import { IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import {
  MACHINE_STATUSES, MACHINE_TYPES, type MachineStatus, type MachineType,
} from '@app/contracts';
import { PageQuery } from '../pagination';

export class ListMachinesQuery extends PageQuery {
  @IsOptional() @IsUUID() siteId?: string;
  @IsOptional() @IsUUID() contractorId?: string;
  @IsOptional() @IsIn(MACHINE_TYPES) type?: MachineType;
  @IsOptional() @IsIn(MACHINE_STATUSES) status?: MachineStatus;
}

class MachineBaseDto {
  @IsOptional() @IsUUID() contractorId?: string;
  @IsOptional() @IsIn(MACHINE_TYPES) type?: MachineType;
  @IsOptional() @IsString() @MaxLength(100) model?: string;
  @IsOptional() @IsString() @MaxLength(50) plateNo?: string;
  @IsOptional() @IsString() @MaxLength(50) driver?: string;
  @IsOptional() @IsDateString() inspectionDue?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsIn(MACHINE_STATUSES) status?: MachineStatus;
}

export class CreateMachineDto extends MachineBaseDto {
  @IsUUID() siteId: string;
  @IsIn(MACHINE_TYPES) declare type: MachineType;
}

export class UpdateMachineDto extends MachineBaseDto {}
