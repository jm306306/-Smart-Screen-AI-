import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { DataPlatformModule } from '../data-platform/data-platform.module';
import { LimsController } from './lims.controller';
import { LimsPublicController } from './lims-public.controller';
import { LimsInboxService } from './lims-inbox.service';
import { LimsService } from './lims.service';

/**
 * 检测实验室（LIMS）
 *
 * 这一版是"一条链"的竖切：任务单 → 样品 → 检测项 → 录入 → 校核 → 审核 → 批准。
 * 采样排单、报告排版、仪器协议、试剂库存都还没进来，边界写在方案文档里。
 */
@Module({
  imports: [DataPlatformModule, AdminModule],
  controllers: [LimsController, LimsPublicController],
  providers: [LimsService, LimsInboxService],
  exports: [LimsService],
})
export class LimsModule {}
