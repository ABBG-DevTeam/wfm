import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RedisModule, resolveJwtSecret } from '@app/common';
import { Organization } from '../entities/organization.entity';
import { User } from '../entities/user.entity';
import { LoginHistory } from '../entities/login-history.entity';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { IdentityGrpcController } from './identity.grpc.controller';
import { SessionService } from './session.service';
import { SessionStore } from './session.store';

@Module({
  imports: [
    TypeOrmModule.forFeature([Organization, User, LoginHistory]),
    // 리프레시 세션 저장소. REDIS_HOST가 없으면 SessionStore가 인메모리로 폴백한다.
    RedisModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: resolveJwtSecret(config.get<string>('JWT_SECRET')),
        // 수명은 발급할 때 토큰별로 정한다(액세스 15분 / 리프레시 14일) — 여기서 기본값을
        // 주면 리프레시까지 그 값으로 서명돼 조용히 짧아진다.
      }),
    }),
  ],
  controllers: [AuthController, IdentityGrpcController],
  providers: [AuthService, SessionService, SessionStore],
})
export class AuthModule {}
