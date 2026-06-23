import { randomUUID } from 'crypto';
import type { Params } from 'nestjs-pino';
import type { IncomingMessage, ServerResponse } from 'http';

/**
 * 모든 서비스가 공유하는 구조화 로깅(JSON) 설정.
 *
 * MSA에서 로그는 컨테이너 N개에 흩어진다. 그래서 두 가지가 핵심이다:
 *  1) 구조화(JSON) — 기계가 파싱/검색 가능
 *  2) correlation ID — 한 요청을 서비스 경계를 넘어 추적하는 식별자
 *
 * 들어온 요청에 x-correlation-id 헤더가 있으면 그대로 잇고(=상위 서비스가 보낸 것),
 * 없으면 새로 발급한다. 응답 헤더로도 돌려줘 클라이언트/다음 서비스가 이어받게 한다.
 */
export function loggerOptions(service: string): Params {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    pinoHttp: {
      name: service,
      level: process.env.LOG_LEVEL || 'info',
      // 민감정보 마스킹 — 로그에 토큰·쿠키·비밀번호가 남지 않게.
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          '*.password',
          '*.passwordHash',
        ],
        censor: '[REDACTED]',
      },
      // 모든 로그 줄에 어떤 서비스인지 박아둔다.
      customProps: () => ({ service }),
      // correlation ID 부여/전파
      genReqId: (req: IncomingMessage, res: ServerResponse) => {
        const existing = (req.headers['x-correlation-id'] as string) || undefined;
        const id = existing ?? randomUUID();
        res.setHeader('x-correlation-id', id);
        return id;
      },
      // 개발 중엔 사람이 읽기 좋게, 프로덕션에선 순수 JSON(수집기로 보냄)
      transport: isProd
        ? undefined
        : {
            target: 'pino-pretty',
            options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' },
          },
    },
  };
}
