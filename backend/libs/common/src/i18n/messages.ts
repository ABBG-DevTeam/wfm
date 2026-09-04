import { I18nService } from 'nestjs-i18n';
import {
  FALLBACK_LANGUAGE,
  SUPPORTED_LANGUAGES,
  type ResponseCode,
  type SupportedLanguage,
} from './response-code';

/**
 * 응답 코드 → 사용자 언어 메시지.
 *
 * 예외 필터·인터셉터는 Nest DI 밖(전역 필터로 등록)에서도 동작해야 해서
 * I18nService를 정적으로 한 번 물려 준다(부팅 시 app.module에서 `Messages.bind(i18n)`).
 *
 * **바인딩 전이거나 번역이 없으면 코드 자체를 돌려준다** — 여기서 죽으면
 * 진짜 에러가 번역 실패에 가려진다. 메시지 국제화는 부가 기능이지 필수 경로가 아니다.
 */
export class Messages {
  private static i18n: I18nService | null = null;

  static bind(i18n: I18nService): void {
    Messages.i18n = i18n;
  }

  /** Accept-Language 헤더 → 지원 언어. `ko-KR,en;q=0.9` → `ko` */
  static resolveLanguage(header?: string): SupportedLanguage {
    if (!header) return FALLBACK_LANGUAGE;
    const primary = header.split(',')[0].split('-')[0].trim().toLowerCase();
    return (SUPPORTED_LANGUAGES as readonly string[]).includes(primary)
      ? (primary as SupportedLanguage)
      : FALLBACK_LANGUAGE;
  }

  /**
   * 번역. `{roles}` 같은 자리표시자는 args로 채운다.
   * 번역 실패 시 fallback으로 코드 문자열을 그대로 준다(예외를 던지지 않는다).
   */
  static translate(
    code: ResponseCode | string,
    lang: SupportedLanguage = FALLBACK_LANGUAGE,
    args?: Record<string, unknown>,
  ): string {
    if (!Messages.i18n) return code;
    try {
      const message = Messages.i18n.translate(`response.${code}`, { lang, args });
      return typeof message === 'string' ? message : code;
    } catch {
      return code;
    }
  }
}
