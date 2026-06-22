import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Messages } from './i18n/messages';
import { RESPONSE_CODE, type ResponseCode } from './i18n/response-code';

/**
 * ── 전역 예외 필터 ────────────────────────────────────────────────────────
 * 어떤 예외가 나든 응답을 **성공 응답과 같은 모양**으로 통일한다:
 *
 *   { code, message, statusCode }
 *
 * 하는 일 세 가지:
 *  1) HttpException / AppException / 다운스트림 에러 / 알 수 없는 예외를 한 모양으로 정규화
 *  2) `code`를 요청 언어로 번역 (i18n)
 *  3) 500은 내부 사정을 노출하지 않는다 — 원인은 서버 로그에만 남긴다
 *
 * `@Catch()`에 인자가 없어 **모든** 예외를 잡는다. HttpException만 잡으면
 * DB 에러·TypeError 같은 진짜 사고가 Nest 기본 형태로 새어나가 프론트 파싱이 깨진다.
 * ─────────────────────────────────────────────────────────────────────────
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const { status, code, args, detail } = this.normalize(exception);
    const lang = Messages.resolveLanguage(
      (req.query?.lang as string) ||
        (req.headers?.['x-lang'] as string) ||
        req.headers?.['accept-language'],
    );

    const body = {
      code,
      message: Messages.translate(code, lang, args),
      statusCode: status,
    };

    const line = `${req.method} ${req.originalUrl ?? req.url} ${status} ${code}`;
    if (status >= 500) {
      // 500은 원인(스택)이 서버에만 남아야 한다. 응답에는 일반 메시지만 나간다.
      this.logger.error(`${line} — ${detail}`, exception instanceof Error ? exception.stack : undefined);
    } else {
      this.logger.warn(`${line} — ${detail}`);
    }

    res.status(status).json(body);
  }

  private normalize(exception: unknown): {
    status: number;
    code: ResponseCode | string;
    args?: Record<string, unknown>;
    detail: string;
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();

      // 1) AppException 또는 다운스트림(core)이 이미 코드로 응답한 경우 — 그 코드를 그대로 쓴다.
      //    게이트웨이가 core의 에러 본문을 그대로 전달하므로 여기서 번역만 하면 된다.
      if (typeof raw === 'object' && raw !== null) {
        const obj = raw as Record<string, any>;
        if (typeof obj.code === 'string') {
          return {
            status,
            code: obj.code,
            args: obj.args,
            detail: obj.code,
          };
        }
        // 2) ValidationPipe — message가 배열로 온다. 어떤 필드가 틀렸는지는 로그에만 남긴다.
        const message = Array.isArray(obj.message)
          ? obj.message.join(', ')
          : String(obj.message ?? exception.message);
        return {
          status,
          code: status === HttpStatus.BAD_REQUEST ? RESPONSE_CODE.VALIDATION_FAILED : this.statusToCode(status),
          detail: message,
        };
      }

      // 3) 문자열 본문 (Nest 내장 예외 대부분)
      return { status, code: this.statusToCode(status), detail: String(raw) };
    }

    // 4) 알 수 없는 예외 — DB 오류, TypeError 등. 내부 사정은 감춘다.
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      code: RESPONSE_CODE.INTERNAL_SERVER_ERROR,
      detail: exception instanceof Error ? exception.message : String(exception),
    };
  }

  private statusToCode(status: number): ResponseCode {
    const map: Record<number, ResponseCode> = {
      [HttpStatus.BAD_REQUEST]: RESPONSE_CODE.BAD_REQUEST,
      [HttpStatus.UNAUTHORIZED]: RESPONSE_CODE.UNAUTHORIZED,
      [HttpStatus.FORBIDDEN]: RESPONSE_CODE.FORBIDDEN,
      [HttpStatus.NOT_FOUND]: RESPONSE_CODE.NOT_FOUND,
      [HttpStatus.CONFLICT]: RESPONSE_CODE.CONFLICT,
      [HttpStatus.TOO_MANY_REQUESTS]: RESPONSE_CODE.TOO_MANY_REQUESTS,
      [HttpStatus.SERVICE_UNAVAILABLE]: RESPONSE_CODE.SERVICE_UNAVAILABLE,
      // 다운스트림(core·identity)에 닿지 못한 경우 — 우리 버그가 아니라 의존 장애다.
      [HttpStatus.BAD_GATEWAY]: RESPONSE_CODE.SERVICE_UNAVAILABLE,
      [HttpStatus.GATEWAY_TIMEOUT]: RESPONSE_CODE.SERVICE_UNAVAILABLE,
      [HttpStatus.INTERNAL_SERVER_ERROR]: RESPONSE_CODE.INTERNAL_SERVER_ERROR,
    };
    return map[status] ?? RESPONSE_CODE.INTERNAL_SERVER_ERROR;
  }
}
