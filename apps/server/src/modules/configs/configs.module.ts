import { Module } from '@nestjs/common';
import { ConfigsService } from './configs.service';
import { ConfigsController } from './configs.controller';
import { ViteConfigGenerator } from './vite-config.generator';
import { ExportGenerator } from './export.generator';
import { AssetsService } from '../assets/assets.service';

@Module({
  providers: [ConfigsService, ViteConfigGenerator, ExportGenerator, AssetsService],
  controllers: [ConfigsController],
  exports: [ConfigsService, ViteConfigGenerator, ExportGenerator],
})
export class ConfigsModule {}
