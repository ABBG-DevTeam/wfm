import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Site } from '../../entities/site.entity';
import { SiteLine } from '../../entities/site-line.entity';
import { SiteRequiredDoc } from '../../entities/site-required-doc.entity';
import { SitesController } from './sites.controller';
import { SitesService } from './sites.service';

@Module({
  imports: [TypeOrmModule.forFeature([Site, SiteLine, SiteRequiredDoc])],
  controllers: [SitesController],
  providers: [SitesService],
  exports: [SitesService],
})
export class SitesModule {}
