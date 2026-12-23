import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { DataPlatformModule } from '../data-platform/data-platform.module';
import { MedicalAnalyticsService } from './medical-analytics.service';
import { MedicalLiveController } from './medical-live.controller';
import { MedicalStoreService } from './medical-store.service';

/** 医疗行业 · 患者端与大屏实时联动（内存态，供演示与二次接入参考） */
@Module({
  imports: [AdminModule, DataPlatformModule],
  controllers: [MedicalLiveController],
  providers: [MedicalStoreService, MedicalAnalyticsService],
})
export class MedicalModule {}
