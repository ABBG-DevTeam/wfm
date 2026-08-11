import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsIn, IsNotEmpty, IsString, MinLength } from 'class-validator';
import { ROLES, Role } from '@app/common';

// 게이트웨이 = 외부 API 표면. 이 DTO들이 곧 프론트가 보는 요청 스펙이며,
// @ApiProperty 데코레이터에서 OpenAPI 문서가 자동 생성된다.
//
// 이 파일은 **뼈대(계정·인증)** 몫이다. 제품 도메인 DTO는 domain.dto.ts에 있다.

export class SignupDto {
  @ApiProperty({ example: '더블유에프엠건설', description: '조직(테넌트) 이름' })
  @IsString()
  @IsNotEmpty()
  orgName: string;

  @ApiProperty({ example: 'admin@example.com', description: '로그인 이메일' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'password123', minLength: 8, description: '비밀번호(8자 이상)' })
  @IsString()
  @MinLength(8)
  password: string;
}

export class LoginDto {
  @ApiProperty({ example: 'admin@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'password123' })
  @IsString()
  @IsNotEmpty()
  password: string;
}

export class CreateMemberDto {
  @ApiProperty({ example: 'manager@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'password123', minLength: 8 })
  @IsString()
  @MinLength(8)
  password: string;

  @ApiProperty({
    enum: ROLES,
    example: 'admin',
    description: 'owner=조직관리자 · admin=안전관리자 · member=현장담당자',
  })
  @IsIn(ROLES as unknown as string[])
  role: Role;
}
