import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Observable, map } from 'rxjs';
import { Messages } from './i18n/messages';
import { RESPONSE_CODE } from './i18n/response-code';

/**
 * ── 표준 응답 봉투 ────────────────────────────────────────────────────────
 * 성공이든 실패든 프론트가 **항상 같은 모양**을 받게 한다.
 *
 *   성공: { code: 'SUCCESS', message: '성공했습니다.', statusCode: 200, payload: … }
 *   실패: { code: 'SITE_NOT_FOUND', message: '현장을 찾을 수 없습니다.', statusCode: 404 }
 *
 * 봉투는 **게이트웨이(외부 경계)에서만** 씌운다. core/identity는 순수한 데이터를 돌려주고,
 * 게이트웨이가 그걸 payload에 담는다 — 그래서 서비스 간 호출에는 봉투가 끼지 않는다.
 * ─────────────────────────────────────────────────────────────────────────
 */
export class ApiResponseDto<T = unknown> {
  @ApiProperty({ example: 'SUCCESS', description: '응답 코드 (실패 시 에러 코드 — 프론트는 이걸로 분기한다)' })
  code!: string;

  @ApiProperty({ example: '성공했습니다.', description: '사용자에게 보여줄 메시지 (요청 언어로 번역됨)' })
  message!: string;

  @ApiProperty({ example: 200, description: 'HTTP 상태 코드' })
  statusCode!: number;

  @ApiProperty({ description: '응답 데이터', required: false })
  payload?: T;
}

/**
 * 모든 성공 응답을 봉투에 담는 인터셉터.
 *
 * 컨트롤러는 순수한 데이터만 return하면 된다 — 40여 개 라우트에 `ApiResponseDto.success(...)`를
 * 손으로 붙이지 않는다(반드시 빠뜨리는 라우트가 생긴다).
 *
 * message는 요청 언어로 번역한다 — 에러만 번역되고 성공은 한국어로 고정되면 반쪽짜리가 된다.
 */
@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<T, ApiResponseDto<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiResponseDto<T>> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const lang = Messages.resolveLanguage(
      req.query?.lang || req.headers?.['x-lang'] || req.headers?.['accept-language'],
    );

    return next.handle().pipe(
      map((payload: T) => ({
        code: RESPONSE_CODE.SUCCESS,
        message: Messages.translate(RESPONSE_CODE.SUCCESS, lang),
        statusCode: http.getResponse().statusCode ?? 200,
        payload,
      })),
    );
  }
}
