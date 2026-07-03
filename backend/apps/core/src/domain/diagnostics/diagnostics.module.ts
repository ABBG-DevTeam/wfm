import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Diagnostic } from '../../entities/diagnostic.entity';
import { DiagnosticHistory } from '../../entities/diagnostic-history.entity';
import { EvaluationItem } from '../../entities/evaluation-item.entity';
import { EvaluationClass } from '../../entities/evaluation-class.entity';
import { Site } from '../../entities/site.entity';
import { SiteLine } from '../../entities/site-line.entity';
import { Contractor } from '../../entities/contractor.entity';
import { Engineer } from '../../entities/engineer.entity';
import { DiagnosticsController } from './diagnostics.controller';
import { DiagnosticsService } from './diagnostics.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Diagnostic, DiagnosticHistory, EvaluationItem, EvaluationClass,
      // 참조 무결성 검사용 — FK가 없어 서비스가 직접 확인한다
      Site, SiteLine, Contractor, Engineer,
    ]),
  ],
  controllers: [DiagnosticsController],
  providers: [DiagnosticsService],
  exports: [DiagnosticsService],
})
export class DiagnosticsModule {}
