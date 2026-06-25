import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';
import { ROLES, Role } from '@app/common';

export class SignupDto {
  @IsString()
  @IsNotEmpty()
  orgName: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;
}

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @IsNotEmpty()
  password: string;
}

/** 조직에 멤버 추가 (owner/admin이 호출). */
export class CreateMemberDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsIn(ROLES as unknown as string[])
  role: Role;
}

/** 멤버 역할 수정. 지금은 역할만 바꾼다(이메일=로그인 식별자라 불변). */
export class UpdateMemberDto {
  @IsOptional()
  @IsIn(ROLES as unknown as string[])
  role?: Role;
}
