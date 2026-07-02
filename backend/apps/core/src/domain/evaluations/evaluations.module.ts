import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Evaluation } from '../../entities/evaluation.entity';
import { EvaluationClass } from '../../entities/evaluation-class.entity';
import { EvaluationItem } from '../../entities/evaluation-item.entity';
import { EvaluationsController } from './evaluations.controller';
import { EvaluationsService } from './evaluations.service';

@Module({
  imports: [TypeOrmModule.forFeature([Evaluation, EvaluationClass, EvaluationItem])],
  controllers: [EvaluationsController],
  providers: [EvaluationsService],
  // 진단 등록의 연쇄 조회가 이 서비스를 그대로 쓴다
  exports: [EvaluationsService],
})
export class EvaluationsModule {}
