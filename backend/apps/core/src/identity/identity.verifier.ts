import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom, timeout } from 'rxjs';
import { AppException, GRPC_STATUS_NOT_FOUND, GRPC_TIMEOUT_MS, RESPONSE_CODE } from '@app/common';
import { IDENTITY_CLIENT, IdentityServiceClient } from '@app/contracts';

/**
 * 생성 요청을 낸 사용자가 **실제로 그 조직에 존재하는지** identity에 gRPC로 확인한다.
 *
 * 게이트웨이가 이미 JWT를 검증하지만, 그것만으로는 부족한 경우가 있다:
 *  - 토큰 발급 후 탈퇴·소속 변경된 사용자 (토큰 만료 전까지 유효해 보인다)
 *  - core를 게이트웨이 밖에서 직접 호출하는 경로
 * 데이터 소유 원칙상 사용자는 identity가 소유하므로, 판단도 identity에 묻는다.
 *
 * 모든 쓰기 경로가 이 한 곳을 거친다(서비스마다 gRPC 코드를 복붙하지 않는다).
 */
@Injectable()
export class IdentityVerifier implements OnModuleInit {
  private identity: IdentityServiceClient;

  constructor(@Inject(IDENTITY_CLIENT) private readonly client: ClientGrpc) {}

  onModuleInit() {
    this.identity = this.client.getService<IdentityServiceClient>('IdentityService');
  }

  /** 사용자가 존재하고 해당 조직 소속인지 확인. 아니면 throw. */
  async verifyMember(orgId: string, userId: string): Promise<void> {
    let user: { id: string; email: string; orgId: string };
    try {
      // 마감시한(timeout)으로 감싼다 — identity가 멈춰도 여기서 무한 대기하지 않는다.
      user = await lastValueFrom(
        this.identity.getUser({ id: userId }).pipe(timeout(GRPC_TIMEOUT_MS)),
      );
    } catch (e: any) {
      // NOT_FOUND = 진짜 없는 사용자(클라이언트 잘못 → 400).
      // 그 외(타임아웃·연결실패)는 의존 장애 → 503. 둘을 섞으면 장애를 사용자 탓으로 오인한다.
      if (e?.code === GRPC_STATUS_NOT_FOUND) {
        throw AppException.badRequest(RESPONSE_CODE.IDENTITY_USER_INVALID);
      }
      throw AppException.unavailable(RESPONSE_CODE.IDENTITY_UNAVAILABLE);
    }
    if (user.orgId !== orgId) {
      throw AppException.badRequest(RESPONSE_CODE.IDENTITY_ORG_MISMATCH);
    }
  }
}
