import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { MedicalLiveController } from './medical-live.controller';

/** 医疗行业 · 患者端与大屏实时联动（内存态，供演示与二次接入参考） */
@Module({
  imports: [AdminModule],
  controllers: [MedicalLiveController],
})
export class MedicalModule {}
