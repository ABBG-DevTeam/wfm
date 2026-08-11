import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import { json, urlencoded } from 'express';
import { HttpExceptionFilter, ResponseEnvelopeInterceptor } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  // 보안 헤더. Swagger UI(/api)를 위해 CSP는 끔(필요 시 별도 정책으로 켤 것).
  app.use(helmet({ contentSecurityPolicy: false }));

  // 본문 크기 상한 — 출역 일괄 등록(최대 500명)·점검 지적 100건이 기본값 100kb를 넘는다.
  // 파일 자체는 presigned URL로 스토리지에 직접 올라가므로 이 값이 더 클 필요는 없다.
  const bodyLimit = process.env.BODY_LIMIT || '20mb';
  app.use(json({ limit: bodyLimit }));
  app.use(urlencoded({ limit: bodyLimit, extended: true }));

  // CORS — 프론트엔드 출처 허용. CORS_ORIGINS 미설정/빈값이면 개발 편의로 전체 허용.
  // 빈 문자열을 filter(Boolean)로 걸러야 ""→[""] 버그를 피한다.
  const origins = process.env.CORS_ORIGINS?.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin: origins && origins.length ? origins : true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    // 언어 전환(x-lang)과 요청 추적(x-correlation-id)을 프론트가 쓸 수 있게 허용/노출한다.
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept-Language',
      'x-lang',
      'x-correlation-id',
    ],
    exposedHeaders: ['x-correlation-id'],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // DTO에 없는 필드는 잘라낸다 (mass-assignment 차단)
      transform: true,
      transformOptions: { enableImplicitConversion: true }, // 쿼리스트링 숫자·불리언 변환
    }),
  );

  // 성공은 인터셉터가 봉투에 담고, 실패는 필터가 같은 모양으로 만든다
  // → 프론트는 항상 { code, message, statusCode, payload? } 하나만 파싱하면 된다.
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  // API 버전 프리픽스. health는 제외 — 로드밸런서·compose 헬스체크가 버전을 모른다.
  const prefix = process.env.API_PREFIX ?? 'api/v1';
  if (prefix) {
    app.setGlobalPrefix(prefix, { exclude: ['health'] });
  }

  // OpenAPI(스웨거) 문서. 운영에서는 기본으로 끈다 — 내부 API 구조를 공개할 이유가 없다.
  // 운영에서도 켜야 하면 SWAGGER_ENABLED=true.
  const swaggerEnabled =
    process.env.SWAGGER_ENABLED === 'true' ||
    (process.env.SWAGGER_ENABLED !== 'false' && process.env.NODE_ENV !== 'production');

  if (swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle(process.env.API_TITLE || 'WFM 안전관리 API')
      .setDescription(
        '건설현장 안전관리 관리자 API — 현장·협력사·근로자·출역·점검·교육·아차사고·대시보드 (단일 진입점)\n\n' +
          '**응답 형태**: 성공·실패 모두 `{ code, message, statusCode, payload? }`\n\n' +
          '**언어**: `Accept-Language: en` 또는 `x-lang: en` (기본 ko) — message가 해당 언어로 번역된다.',
      )
      .setVersion('1.0.0')
      .addBearerAuth() // 보호 라우트에 Authorization: Bearer <JWT>
      .build();
    const document = SwaggerModule.createDocument(app, config);
    // /api = 테스트 UI, /api-json = 복붙/AI용 OpenAPI 스펙(JSON)
    SwaggerModule.setup('api', app, document, {
      // 토큰을 넣어 두면 새로고침해도 유지된다 (QA가 매번 다시 붙여넣지 않게)
      swaggerOptions: { persistAuthorization: true },
    });
  }

  const httpPort = process.env.HTTP_PORT || 3000;
  await app.listen(httpPort);
  app
    .get(Logger)
    .log(
      `gateway HTTP=${httpPort} · prefix=/${prefix} · Swagger=${swaggerEnabled ? '/api' : '비활성'}`,
    );
}
bootstrap();
