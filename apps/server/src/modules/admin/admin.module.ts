import { Module } from '@nestjs/common';
import { DataPlatformModule } from '../data-platform/data-platform.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

/** 管理端：领域清单驱动的菜单/权限/字典/日志 + 报警域闭环 */
@Module({
  imports: [DataPlatformModule],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
