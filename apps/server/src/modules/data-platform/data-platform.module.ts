import { Module } from '@nestjs/common';
import { AiBriefController } from './ai-brief.controller';
import { AlarmActionsController } from './alarm-actions.controller';
import { CopilotController } from './copilot.controller';
import { DiagnosisController } from './diagnosis.controller';
import { ActionsService } from './actions.service';
import { CopilotService } from './copilot.service';
import { DiagnosisService } from './diagnosis.service';
import { DataPlatformController } from './data-platform.controller';
import { DatabaseService } from './db/database.service';
import { StatsService } from './stats/stats.service';
import { TopologyService } from './topology.service';

/** 公用数据底座：基准库 + 统一对象/事件/拓扑 + 指标统计 + 受控动作 */
@Module({
  controllers: [DataPlatformController, AlarmActionsController, CopilotController, DiagnosisController, AiBriefController],
  providers: [DatabaseService, StatsService, TopologyService, ActionsService, CopilotService, DiagnosisService],
  exports: [DatabaseService, StatsService, TopologyService, ActionsService, CopilotService],
})
export class DataPlatformModule {}
