import { Module } from '@nestjs/common';
import { DataPlatformModule } from '../data-platform/data-platform.module';
import { CampusAnalyticsService } from './campus-analytics.service';
import { CampusController } from './campus.controller';
import { CampusSecurityService } from './campus-security.service';

/** 智慧校园 · 校情聚合（校门 / 教学 / 安防 / 能耗 / 后勤）+ 安防事件处置闭环 */
@Module({
  imports: [DataPlatformModule],
  controllers: [CampusController],
  providers: [CampusAnalyticsService, CampusSecurityService],
})
export class CampusModule {}
