import { Module } from '@nestjs/common';
import { DataPlatformModule } from '../data-platform/data-platform.module';
import { HrController } from './hr.controller';
import { HrService } from './hr.service';

/** 智慧 HR · 人力数字化聚合（编制 / 在岗 / 流动 / 考勤 / 招聘 / 培训 / 离职风险） */
@Module({
  imports: [DataPlatformModule],
  controllers: [HrController],
  providers: [HrService],
})
export class HrModule {}
