import { join } from 'path';
import type { Observable } from 'rxjs';

/** gRPC proto의 package 이름 (identity.proto의 `package identity;`) */
export const IDENTITY_PACKAGE = 'identity';

/**
 * proto 파일의 절대 경로.
 * process.cwd() 기준 — 로컬 실행(cwd=레포 루트)과 Docker(WORKDIR=/app) 모두에서 동작한다.
 */
export const IDENTITY_PROTO_PATH = join(process.cwd(), 'libs/contracts/identity.proto');

/** DI 토큰: core 등 서비스가 gRPC 클라이언트를 주입받을 때 쓴다. */
export const IDENTITY_CLIENT = 'IDENTITY_CLIENT';

// --- proto 메시지에 대응하는 TS 타입 (proto-loader는 snake_case → camelCase로 변환) ---
export interface GetUserRequest {
  id: string;
}

export interface UserResponse {
  id: string;
  email: string;
  orgId: string;
}

/** gRPC 클라이언트가 노출하는 메서드 시그니처. rxjs Observable을 반환한다. */
export interface IdentityServiceClient {
  getUser(request: GetUserRequest): Observable<UserResponse>;
}
