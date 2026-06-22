import { HttpException, HttpStatus } from '@nestjs/common';
import type { ResponseCode } from './i18n/response-code';
import { RESPONSE_CODE } from './i18n/response-code';

/**
 * ── 도메인 예외 ───────────────────────────────────────────────────────────
 * 서비스는 **문장이 아니라 코드**를 던진다.
 *
 *   throw new AppException(RESPONSE_CODE.SITE_NOT_FOUND, HttpStatus.NOT_FOUND);
 *
 * 번역은 게이트웨이의 예외 필터가 요청 언어로 한다. 그래서:
 *  - 국문/영문(그 이상)을 추가해도 서비스 코드는 안 바뀐다
 *  - 프론트가 `code`로 분기할 수 있다 (문장 비교라는 최악의 패턴을 안 쓰게 된다)
 *
 * args는 `{roles}` 같은 자리표시자를 채운다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export class AppException extends HttpException {
  constructor(
    readonly code: ResponseCode,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly args?: Record<string, unknown>,
  ) {
    // 본문에 code/args를 실어 보낸다 — 다운스트림(core) → 게이트웨이로 그대로 전달돼 거기서 번역된다.
    super({ code, args }, status);
  }

  static notFound(code: ResponseCode, args?: Record<string, unknown>) {
    return new AppException(code, HttpStatus.NOT_FOUND, args);
  }

  static badRequest(code: ResponseCode, args?: Record<string, unknown>) {
    return new AppException(code, HttpStatus.BAD_REQUEST, args);
  }

  static conflict(code: ResponseCode, args?: Record<string, unknown>) {
    return new AppException(code, HttpStatus.CONFLICT, args);
  }

  static forbidden(code: ResponseCode = RESPONSE_CODE.FORBIDDEN, args?: Record<string, unknown>) {
    return new AppException(code, HttpStatus.FORBIDDEN, args);
  }

  static unauthorized(
    code: ResponseCode = RESPONSE_CODE.UNAUTHORIZED,
    args?: Record<string, unknown>,
  ) {
    return new AppException(code, HttpStatus.UNAUTHORIZED, args);
  }

  static unavailable(
    code: ResponseCode = RESPONSE_CODE.SERVICE_UNAVAILABLE,
    args?: Record<string, unknown>,
  ) {
    return new AppException(code, HttpStatus.SERVICE_UNAVAILABLE, args);
  }
}
