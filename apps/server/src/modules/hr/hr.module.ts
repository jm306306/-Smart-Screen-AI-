import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { DataPlatformModule } from '../data-platform/data-platform.module';
import { HrAdminController } from './hr-admin.controller';
import { HrAdminService } from './hr-admin.service';
import { HrPlanRequestController } from './hr-plan-request.controller';
import { HrPlanRequestService } from './hr-plan-request.service';
import { HrPlanService } from './hr-plan.service';
import { HrImportDraftService } from './hr-import-draft.service';
import { HrSnapshotService } from './hr-snapshot.service';
import { HrEmpImportService } from './hr-emp-import.service';
import { HrController } from './hr.controller';
import { HrService } from './hr.service';

/**
 * 智慧 HR
 *  - HrController / HrService：只读聚合，给大屏六页（一页一个接口）
 *  - HrAdminController / HrAdminService：台账增删改查，给后台（审计复用 AdminService）
 *  - HrPlanService：编制版本（带生效日），快照算"那天编制是多少"靠它
 *  - HrPlanRequestService：编制变更审批（提报—审核—生效），只它有权让编制真正变
 *  - HrSnapshotService：日快照，读写两侧都依赖（大屏要趋势、后台要历史），单独成 service 不塞进任何一边
 */
@Module({
  imports: [DataPlatformModule, AdminModule],
  controllers: [HrController, HrAdminController, HrPlanRequestController],
  providers: [HrEmpImportService, HrService, HrAdminService, HrPlanService, HrPlanRequestService, HrSnapshotService, HrImportDraftService],
  exports: [HrEmpImportService, HrSnapshotService, HrPlanService],
})
export class HrModule {}
