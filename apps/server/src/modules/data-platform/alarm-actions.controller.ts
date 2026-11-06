import { Body, Controller, Get, Param, Post, Query, UseFilters } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ActionsService, type ActionInput } from './actions.service';
import { V1ExceptionFilter } from './data-platform.filter';

/**
 * 报警动作层：受控执行 + 审计 + 10 分钟回滚。
 * 控制类动作（开关阀、启停设备）不在此接口，必须走操作票。
 */
@Controller('v1')
@UseFilters(V1ExceptionFilter)
export class AlarmActionsController {
  constructor(private readonly actions: ActionsService) {}

  private ok<T>(data: T) {
    return { code: 0, message: 'ok', requestId: randomUUID(), data };
  }

  @Post('alarms/:id/actions')
  execute(@Param('id') id: string, @Body() body: ActionInput) {
    return this.ok(this.actions.execute(id, body));
  }

  @Post('alarms/actions/batch')
  batch(@Body() body: ActionInput & { ids: string[] }) {
    return this.ok(this.actions.batchExecute(body.ids, body));
  }

  @Post('actions/:id/rollback')
  rollback(@Param('id') id: string, @Body() body: { actor: string; reason?: string }) {
    return this.ok(this.actions.rollback(id, body.actor, body.reason));
  }

  @Get('actions')
  list(@Query() q: Record<string, string>) {
    return this.ok({
      items: this.actions.list({
        targetId: q.targetId,
        limit: Number(q.limit ?? 20) || 20,
      }),
    });
  }
}
