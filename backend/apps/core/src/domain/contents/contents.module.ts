import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notice } from '../../entities/notice.entity';
import { Reference } from '../../entities/reference.entity';
import { Voc } from '../../entities/voc.entity';
import { VocComment } from '../../entities/voc-comment.entity';
import { NoticesController, ReferencesController, VocsController } from './contents.controller';
import { ContentsService } from './contents.service';

@Module({
  imports: [TypeOrmModule.forFeature([Notice, Reference, Voc, VocComment])],
  controllers: [NoticesController, ReferencesController, VocsController],
  providers: [ContentsService],
  exports: [ContentsService],
})
export class ContentsModule {}
