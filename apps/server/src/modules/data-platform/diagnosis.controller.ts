import { Controller, Get, Param, Post, Query, UseFilters } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { V1ExceptionFilter } from './data-platform.filter';
import { DiagnosisService } from './diagnosis.service';

/** 单条报警 AI 研判：结论 / 根因 / 影响面 / SOP / 相似案例 / 可执行动作 */
@Controller('v1/alarms')
@UseFilters(V1ExceptionFilter)
export class DiagnosisController {
  constructor(private readonly diagnosis: DiagnosisService) {}

  private ok<T>(data: T) {
    return { code: 0, message: 'ok', requestId: randomUUID(), data };
  }

  @Get(':id/diagnosis')
  get(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.ok(this.diagnosis.diagnose(id, tenantId));
  }

  @Post(':id/ai/diagnose')
  post(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.ok(this.diagnosis.diagnose(id, tenantId));
  }
}
