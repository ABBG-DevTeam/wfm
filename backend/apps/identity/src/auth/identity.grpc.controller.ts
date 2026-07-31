import { Controller, NotFoundException } from '@nestjs/common';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { GRPC_STATUS_NOT_FOUND } from '@app/common';
import type { GetUserRequest, UserResponse } from '@app/contracts';
import { AuthService } from './auth.service';

/**
 * gRPC 진입점 — 다른 서비스(core 등)가 호출한다.
 * HTTP 컨트롤러와 달리 @GrpcMethod로 proto의 서비스/메서드에 매핑된다.
 */
@Controller()
export class IdentityGrpcController {
  constructor(private readonly auth: AuthService) {}

  @GrpcMethod('IdentityService', 'GetUser')
  async getUser(data: GetUserRequest): Promise<UserResponse> {
    try {
      const user = await this.auth.getUser(data.id);
      // proto의 org_id ↔ TS orgId 는 proto-loader가 변환해준다.
      return { id: user.id, email: user.email, orgId: user.orgId };
    } catch (e) {
      // 없는 사용자는 gRPC NOT_FOUND로 — 호출측이 "장애(503)"와 "없음(400)"을 구분할 수 있게.
      if (e instanceof NotFoundException) {
        throw new RpcException({ code: GRPC_STATUS_NOT_FOUND, message: '사용자를 찾을 수 없습니다.' });
      }
      throw e;
    }
  }
}
