import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Engineer } from '../../entities/engineer.entity';
import { EngineerDocument } from '../../entities/engineer-document.entity';
import { SiteRequiredDoc } from '../../entities/site-required-doc.entity';
import { EngineersController } from './engineers.controller';
import { EngineersService } from './engineers.service';

@Module({
  imports: [TypeOrmModule.forFeature([Engineer, EngineerDocument, SiteRequiredDoc])],
  controllers: [EngineersController],
  providers: [EngineersService],
  // 대시보드가 제출서류 분포를, 진단이 기술인 검색을 그대로 쓴다
  exports: [EngineersService],
})
export class EngineersModule {}
