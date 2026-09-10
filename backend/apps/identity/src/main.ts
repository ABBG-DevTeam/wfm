import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { Logger } from 'nestjs-pino';
import { HttpExceptionFilter } from '@app/common';
import { IDENTITY_PACKAGE, IDENTITY_PROTO_PATH } from '@app/contracts';
import { AppModule } from './app.module';

async function bootstrap() {
  // bufferLogs: 부팅 로그도 pino로 통일
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 에러를 { code, message, statusCode }로 정규화 — 게이트웨이가 code로 번역할 수 있게.
  // (core와 같은 이유로 성공 응답 봉투는 씌우지 않는다)
  app.useGlobalFilters(new HttpExceptionFilter());

  // 같은 프로세스가 HTTP + gRPC를 동시에 제공하는 "하이브리드" 앱.
  // gRPC는 다른 서비스 전용 진입점(50051), HTTP는 외부/게이트웨이용(3001).
  app.connectMicroservice<MicroserviceOptions>(
    {
      transport: Transport.GRPC,
      options: {
        package: IDENTITY_PACKAGE,
        protoPath: IDENTITY_PROTO_PATH,
        url: process.env.GRPC_URL || '0.0.0.0:50051',
      },
    },
    { inheritAppConfig: true },
  );

  await app.startAllMicroservices();
  const httpPort = process.env.HTTP_PORT || 3001;
  await app.listen(httpPort);
  app.get(Logger).log(`identity HTTP=${httpPort} gRPC=${process.env.GRPC_URL || '0.0.0.0:50051'}`);
}
bootstrap();
