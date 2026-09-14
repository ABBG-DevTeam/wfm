import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { IDENTITY_CLIENT, IDENTITY_PACKAGE, IDENTITY_PROTO_PATH } from '@app/contracts';
import { IdentityVerifier } from './identity.verifier';

/**
 * core 서비스가 identity 서비스를 gRPC로 호출하기 위한 클라이언트 등록.
 * 같은 .proto(계약)를 공유하므로 양쪽이 같은 인터페이스를 본다.
 *
 * 도메인 모듈은 이 모듈만 import하면 IdentityVerifier를 주입받을 수 있다.
 */
@Module({
  imports: [
    ClientsModule.register([
      {
        name: IDENTITY_CLIENT,
        transport: Transport.GRPC,
        options: {
          package: IDENTITY_PACKAGE,
          protoPath: IDENTITY_PROTO_PATH,
          // 로컬: localhost:50051 / docker-compose: identity:50051
          url: process.env.IDENTITY_GRPC_URL || 'localhost:50051',
        },
      },
    ]),
  ],
  providers: [IdentityVerifier],
  exports: [ClientsModule, IdentityVerifier],
})
export class IdentityClientModule {}
