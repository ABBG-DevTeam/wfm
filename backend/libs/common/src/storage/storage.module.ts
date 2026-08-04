import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { FileService } from './file.service';

/** 파일 저장소를 전역으로 제공 — 어느 도메인 모듈에서든 FileService를 주입받는다. */
@Global()
@Module({
  imports: [ConfigModule],
  providers: [FileService],
  exports: [FileService],
})
export class StorageModule {}
