/**
 * 서비스 간 gRPC 호출 마감시한(ms).
 * 의존 서비스(identity 등)가 느려지거나 멈춰도 호출측이 무한 대기하지 않도록 한 군데서 관리한다.
 * rxjs timeout()과 함께 사용: this.identity.getUser(x).pipe(timeout(GRPC_TIMEOUT_MS))
 * 운영에서 조정 필요하면 GRPC_TIMEOUT_MS 환경변수로 덮어쓴다.
 */
export const GRPC_TIMEOUT_MS = Number(process.env.GRPC_TIMEOUT_MS) || 3000;

/**
 * gRPC 상태코드 NOT_FOUND(=5).
 * 호출측이 "리소스가 진짜 없음(→ 400)" 과 "의존 서비스 장애·지연(→ 503)" 을 구분하는 데 쓴다.
 * (timeout·연결실패는 이 코드가 아니므로 자동으로 503 경로로 떨어진다.)
 */
export const GRPC_STATUS_NOT_FOUND = 5;
