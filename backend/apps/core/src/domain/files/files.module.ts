import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Attachment } from '../../entities/attachment.entity';
import { AttachmentsController, FilesController } from './files.controller';
import { FilesService } from './files.service';

/** FileService는 StorageModule이 @Global로 제공하므로 따로 import하지 않는다. */
@Module({
  imports: [TypeOrmModule.forFeature([Attachment])],
  controllers: [FilesController, AttachmentsController],
  providers: [FilesService],
  exports: [FilesService], // 부모 삭제 시 첨부 정리를 위해 다른 도메인이 쓴다
})
export class FilesModule {}
