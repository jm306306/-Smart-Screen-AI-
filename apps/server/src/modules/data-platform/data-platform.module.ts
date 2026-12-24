import { Module } from '@nestjs/common';
import { AiBriefController } from './ai-brief.controller';
import { AiTraceController } from './ai-trace.controller';
import { AlarmActionsController } from './alarm-actions.controller';
import { CopilotController } from './copilot.controller';
import { DiagnosisController } from './diagnosis.controller';
import { ReportController } from './report.controller';
import { ActionsService } from './actions.service';
import { AiTraceService } from './ai-trace.service';
import { CopilotService } from './copilot.service';
import { StudioCopilotService } from './studio-copilot.service';
import { DiagnosisService } from './diagnosis.service';
import { ReportService } from './report.service';
import { DataPlatformController } from './data-platform.controller';
import { DeviceKeyController } from './device-key.controller';
import { DeviceLedgerController } from './device-ledger.controller';
import { DatabaseService } from './db/database.service';
import { DeviceKeyService } from './device-key.service';
import { DeviceLedgerService } from './device-ledger.service';
import { StatsService } from './stats/stats.service';
import { TopologyService } from './topology.service';

/** 公用数据底座：基准库 + 统一对象/事件/拓扑 + 指标统计 + 受控动作 + 报告生成 + 样本沉淀 */
@Module({
  controllers: [
    DataPlatformController, AlarmActionsController, CopilotController, DiagnosisController,
    AiBriefController, ReportController, AiTraceController, DeviceLedgerController, DeviceKeyController,
  ],
  providers: [
    DatabaseService, StatsService, TopologyService, ActionsService, CopilotService, StudioCopilotService,
    DiagnosisService, ReportService, AiTraceService, DeviceLedgerService, DeviceKeyService,
  ],
  exports: [DatabaseService, StatsService, TopologyService, ActionsService, CopilotService, StudioCopilotService, ReportService, AiTraceService, DeviceLedgerService, DeviceKeyService],
})
export class DataPlatformModule {}
