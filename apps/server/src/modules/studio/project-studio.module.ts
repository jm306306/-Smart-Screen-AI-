import { Module } from '@nestjs/common';
import { ConfigsModule } from '../configs/configs.module';
import { DataPlatformModule } from '../data-platform/data-platform.module';
import { ProjectStudioController } from './project-studio.controller';
import { ProjectStudioService } from './project-studio.service';

/**
 * 项目工作室：项目清单（页面 + 页面级数据源）+ 一键创建 + 后台数据源管理。
 * 配置库复用 ConfigsModule，数据库复用 DataPlatform 的 SQLite。
 */
@Module({
  imports: [DataPlatformModule, ConfigsModule],
  controllers: [ProjectStudioController],
  providers: [ProjectStudioService],
  exports: [ProjectStudioService],
})
export class ProjectStudioModule {}
