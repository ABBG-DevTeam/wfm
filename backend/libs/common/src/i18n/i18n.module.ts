import { Global, Module, OnModuleInit } from '@nestjs/common';
import { AcceptLanguageResolver, HeaderResolver, I18nModule, I18nService, QueryResolver } from 'nestjs-i18n';
import * as path from 'path';
import { FALLBACK_LANGUAGE } from './response-code';
import { Messages } from './messages';

/**
 * 다국어(국문/영문) 설정.
 *
 * 번역 파일은 `backend/i18n/<lang>/response.json`에 있다 — **src 밖**에 둔 이유:
 * NestJS 모노레포가 webpack으로 번들되기 때문에 src 안의 JSON은 산출물에 안 실린다.
 * Dockerfile이 이 폴더를 런타임 이미지로 그대로 복사한다.
 *
 * 언어 결정 순서: `?lang=en` → `x-lang: en` → `Accept-Language` → 기본 ko
 * (프론트에서 강제 전환할 수단을 남겨 둬야 QA가 편하다)
 */
@Global()
@Module({
  imports: [
    I18nModule.forRoot({
      fallbackLanguage: FALLBACK_LANGUAGE,
      loaderOptions: {
        path: process.env.I18N_PATH || path.join(process.cwd(), 'i18n'),
        watch: process.env.NODE_ENV !== 'production',
      },
      resolvers: [
        { use: QueryResolver, options: ['lang'] },
        new HeaderResolver(['x-lang']),
        AcceptLanguageResolver,
      ],
    }),
  ],
  exports: [I18nModule],
})
export class AppI18nModule implements OnModuleInit {
  constructor(private readonly i18n: I18nService) {}

  /** 전역 필터·인터셉터(DI 밖)에서도 쓸 수 있게 정적으로 물려 준다. */
  onModuleInit(): void {
    Messages.bind(this.i18n);
  }
}
