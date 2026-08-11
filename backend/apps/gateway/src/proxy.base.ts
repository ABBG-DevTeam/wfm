/**
 * 도메인 프록시 컨트롤러들이 공유하는 조각.
 *
 * 게이트웨이가 하는 일은 리소스마다 똑같다: **검증된 신원을 헤더로 주입해서 core로 전달.**
 * 그 공통부를 여기 모아 두고, 각 프록시는 라우트·DTO·@Roles만 선언한다.
 */

/** core 주소. 로컬 직접 실행이면 localhost, compose면 서비스명(env로 주입). */
export const CORE_URL = () => process.env.CORE_HTTP_URL || 'http://localhost:3002';

/**
 * 검증된 토큰(req.user)의 신원 + correlation ID를 다운스트림 헤더로 주입한다.
 *
 * 핵심 보안 전환: orgId/userId를 "클라이언트가 보낸 헤더"가 아니라 "JwtAuthGuard가 검증한
 * 토큰"에서 꺼낸다. 그래서 클라이언트는 신원을 위조할 수 없다.
 */
export function contextHeaders(req: any): Record<string, string> {
  return {
    'x-org-id': req.user.orgId,
    'x-user-id': req.user.userId,
    'x-user-role': req.user.role,
    'x-correlation-id': req.id,
  };
}
