import { Module } from '@nestjs/common';
import { DataPlatformController } from './data-platform.controller';
import { DatabaseService } from './db/database.service';
import { StatsService } from './stats/stats.service';
import { TopologyService } from './topology.service';

/** 公用数据底座：基准库 + 统一对象/事件/拓扑 + 指标统计 */
@Module({
  controllers: [DataPlatformController],
  providers: [DatabaseService, StatsService, TopologyService],
  exports: [DatabaseService, StatsService, TopologyService],
})
export class DataPlatformModule {}
