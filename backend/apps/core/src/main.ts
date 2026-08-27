import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { json, urlencoded } from 'express';
import { HttpExceptionFilter } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  // 출역 일괄 등록(최대 500명)·점검 지적 100건이 기본 100kb를 넘는다.
  const bodyLimit = process.env.BODY_LIMIT || '20mb';
  app.use(json({ limit: bodyLimit }));
  app.use(urlencoded({ limit: bodyLimit, extended: true }));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  /**
   * 예외를 `{ code, message, statusCode }`로 정규화한다.
   * core는 내부 서비스라 봉투(ResponseEnvelopeInterceptor)는 씌우지 않는다 —
   * 게이트웨이가 core 응답을 payload에 담기 때문에, 여기서 감싸면 이중 봉투가 된다.
   * 반면 **에러는** 이 모양으로 나가야 게이트웨이가 code를 읽어 요청 언어로 번역할 수 있다.
   */
  app.useGlobalFilters(new HttpExceptionFilter());

  // core는 HTTP만 제공하고, identity는 gRPC '클라이언트'로 호출한다.
  const httpPort = process.env.HTTP_PORT || 3002;
  await app.listen(httpPort);
  app.get(Logger).log(`core HTTP=${httpPort}`);
}
bootstrap();
