import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { DataPlatformModule } from '../data-platform/data-platform.module';
import { HrAdminController } from './hr-admin.controller';
import { HrAdminService } from './hr-admin.service';
import { HrController } from './hr.controller';
import { HrService } from './hr.service';

/**
 * 智慧 HR
 *  - HrController / HrService：只读聚合，给大屏六页（一页一个接口）
 *  - HrAdminController / HrAdminService：台账增删改查，给后台（审计复用 AdminService）
 */
@Module({
  imports: [DataPlatformModule, AdminModule],
  controllers: [HrController, HrAdminController],
  providers: [HrService, HrAdminService],
})
export class HrModule {}
