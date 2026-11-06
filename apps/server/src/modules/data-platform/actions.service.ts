import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from './db/database.service';
import { toDbTime, toLocalIso } from './db/time.util';

export type AlarmAction = 'ack' | 'close' | 'shelve' | 'mark_false' | 'assign';

const ACTION_LABEL: Record<AlarmAction, string> = {
  ack: '确认报警',
  close: '关闭报警',
  shelve: '暂缓处理',
  mark_false: '标记误报',
  assign: '派发工单',
};

const TRANSITIONS: Record<AlarmAction, { from: string[]; to?: string }> = {
  ack: { from: ['active'], to: 'ack' },
  close: { from: ['active', 'ack'], to: 'closed' },
  shelve: { from: ['active', 'ack'], to: 'shelved' },
  mark_false: { from: ['active', 'ack'], to: 'false_positive' },
  assign: { from: ['active', 'ack', 'shelved'] },
};

/** 允许 AI 或人调用的受控动作；其余（如开关阀）一律走操作票 */
const ALLOWED: AlarmAction[] = ['ack', 'close', 'shelve', 'mark_false', 'assign'];

const ROLLBACK_WINDOW_MS = 10 * 60 * 1000;
const BATCH_LIMIT = 100;

interface AlarmRow {
  id: string;
  tenant_id: string;
  status: string;
  ack_time: string | null;
  close_time: string | null;
  level: string;
  group_id: string | null;
}

export interface ActionInput {
  action: string;
  actor: string;
  actorType?: 'human' | 'agent';
  reason?: string;
  approver?: string;
  assignee?: string;
}

@Injectable()
export class ActionsService {
  constructor(private readonly db: DatabaseService) {}

  execute(alarmId: string, input: ActionInput, tenantId = 'local-bjgd') {
    if (!ALLOWED.includes(input.action as AlarmAction)) {
      throw new ForbiddenException({
        message: `动作 ${input.action} 属于控制类，必须走操作票审批`,
        requires_operation_ticket: true,
      });
    }
    if (!input.actor?.trim()) throw new BadRequestException('actor 不能为空（审计要求）');

    const action = input.action as AlarmAction;
    const needReason = action !== 'ack';
    if (needReason && !input.reason?.trim()) throw new BadRequestException(`${action} 必须填写原因`);

    const alarm = this.db.get<AlarmRow>(
      `SELECT * FROM event WHERE id = ? AND tenant_id = ? AND event_type = 'alarm'`,
      alarmId, tenantId,
    );
    if (!alarm) throw new NotFoundException(`报警不存在：${alarmId}`);

    const from = TRANSITIONS[action].from;
    if (!from.includes(alarm.status)) {
      throw new BadRequestException(
        `报警 ${alarmId} 当前状态为 ${alarm.status}，不允许执行 ${action}（允许来源：${from.join(',')}）`,
      );
    }

    const now = toDbTime(new Date());
    const to = TRANSITIONS[action].to ?? alarm.status;

    return this.db.transaction(() => {
      if (action === 'ack') {
        this.db.run('UPDATE event SET status = ?, ack_time = ? WHERE id = ?', to, now, alarmId);
      } else if (action === 'close') {
        this.db.run('UPDATE event SET status = ?, close_time = ? WHERE id = ?', to, now, alarmId);
      } else {
        this.db.run('UPDATE event SET status = ? WHERE id = ?', to, alarmId);
      }

      const workOrderId = action === 'assign' ? this.createWorkOrder(alarm, input, now) : null;

      const actionId = `ACT-${randomUUID().slice(0, 8)}`;
      this.db.run(
        `INSERT INTO action_log
           (id, tenant_id, actor_id, actor_type, action, target_type, target_id, params,
            rollback_payload, status, executed_at)
         VALUES (?, ?, ?, ?, ?, 'alarm', ?, ?, ?, 'executed', ?)`,
        actionId,
        alarm.tenant_id,
        input.actor,
        input.actorType ?? 'human',
        action,
        alarmId,
        JSON.stringify({
          label: ACTION_LABEL[action],
          reason: input.reason ?? null,
          approver: input.approver ?? null,
          workOrderId,
          before: { status: alarm.status, ack_time: alarm.ack_time, close_time: alarm.close_time },
          after: { status: to },
        }),
        JSON.stringify({
          status: alarm.status,
          ack_time: alarm.ack_time,
          close_time: alarm.close_time,
          workOrderId,
        }),
        now,
      );

      return {
        alarmId,
        action,
        label: ACTION_LABEL[action],
        from: alarm.status,
        to,
        actionId,
        workOrderId,
        executedAt: toLocalIso(now),
        rollbackDeadline: toLocalIso(toDbTime(new Date(Date.now() + ROLLBACK_WINDOW_MS))),
      };
    });
  }

  batchExecute(ids: string[], input: ActionInput, tenantId = 'local-bjgd') {
    if (!Array.isArray(ids) || !ids.length) throw new BadRequestException('ids 不能为空');
    if (ids.length > BATCH_LIMIT) throw new BadRequestException(`单批最多 ${BATCH_LIMIT} 条`);
    if (!ALLOWED.includes(input.action as AlarmAction)) {
      throw new ForbiddenException({
        message: `动作 ${input.action} 属于控制类，必须走操作票审批`,
        requires_operation_ticket: true,
      });
    }

    const succeeded: unknown[] = [];
    const failed: Array<{ id: string; reason: string }> = [];
    for (const id of ids) {
      try {
        succeeded.push(this.execute(id, input, tenantId));
      } catch (e) {
        failed.push({ id, reason: e instanceof Error ? e.message : String(e) });
      }
    }

    return {
      action: input.action,
      total: ids.length,
      succeeded: succeeded.length,
      failed,
      items: succeeded,
    };
  }

  rollback(actionId: string, actor: string, reason?: string, tenantId = 'local-bjgd') {
    if (!actor?.trim()) throw new BadRequestException('actor 不能为空（审计要求）');

    const log = this.db.get<{
      id: string;
      target_id: string;
      action: string;
      status: string;
      executed_at: string;
      rollback_payload: string;
      params: string;
    }>(
      `SELECT * FROM action_log WHERE id = ? AND tenant_id = ?`,
      actionId, tenantId,
    );
    if (!log) throw new NotFoundException(`动作记录不存在：${actionId}`);
    if (log.status !== 'executed') throw new BadRequestException(`该动作已是 ${log.status}，不能重复回滚`);

    const elapsed = Date.now() - new Date(log.executed_at.replace(' ', 'T') + 'Z').getTime();
    if (elapsed > ROLLBACK_WINDOW_MS) {
      throw new BadRequestException('已超过 10 分钟回滚窗口');
    }

    const payload = JSON.parse(log.rollback_payload) as {
      status: string;
      ack_time: string | null;
      close_time: string | null;
      workOrderId: string | null;
    };

    const now = toDbTime(new Date());
    return this.db.transaction(() => {
      this.db.run(
        'UPDATE event SET status = ?, ack_time = ?, close_time = ? WHERE id = ?',
        payload.status, payload.ack_time, payload.close_time, log.target_id,
      );
      if (payload.workOrderId) {
        this.db.run('UPDATE work_order SET status = ? WHERE id = ?', 'cancelled', payload.workOrderId);
      }

      this.db.run(
        `INSERT INTO action_log
           (id, tenant_id, actor_id, actor_type, action, target_type, target_id, params,
            rollback_payload, status, executed_at)
         VALUES (?, ?, ?, 'human', 'rollback', 'alarm', ?, ?, NULL, 'executed', ?)`,
        `ACT-${randomUUID().slice(0, 8)}`,
        tenantId,
        actor,
        log.target_id,
        JSON.stringify({ rollbackOf: actionId, reason: reason ?? null }),
        now,
      );
      this.db.run(
        `UPDATE action_log SET status = 'rolled_back', rolled_back_at = ? WHERE id = ?`,
        now, actionId,
      );

      return {
        rollbackOf: actionId,
        alarmId: log.target_id,
        restoredStatus: payload.status,
        workOrderCancelled: payload.workOrderId,
        rolledBackAt: toLocalIso(now),
      };
    });
  }

  list(params: { targetId?: string; limit?: number } = {}, tenantId = 'local-bjgd') {
    const limit = Math.min(Math.max(params.limit ?? 20, 1), 100);
    const rows = this.db.all<Record<string, unknown>>(
      `SELECT id, actor_id, actor_type, action, target_type, target_id, params,
              status, executed_at, rolled_back_at
       FROM action_log
       WHERE tenant_id = ? ${params.targetId ? 'AND target_id = ?' : ''}
       ORDER BY executed_at DESC LIMIT ?`,
      ...(params.targetId ? [tenantId, params.targetId, limit] : [tenantId, limit]),
    );
    return rows.map((r) => ({
      ...r,
      executed_at: r.executed_at ? toLocalIso(r.executed_at as string) : null,
      rolled_back_at: r.rolled_back_at ? toLocalIso(r.rolled_back_at as string) : null,
      params: r.params ? JSON.parse(r.params as string) : null,
    }));
  }

  private createWorkOrder(alarm: AlarmRow, input: ActionInput, now: string): string {
    const workOrderId = `WO-${randomUUID().slice(0, 8)}`;
    this.db.run(
      `INSERT INTO work_order (id, tenant_id, alarm_id, site_id, wo_type, priority, status,
                               assignee, title, note, created_at)
       VALUES (?, ?, ?, NULL, 'alarm_disposal', ?, 'open', ?, ?, ?, ?)`,
      workOrderId,
      alarm.tenant_id,
      alarm.id,
      alarm.level === 'L1' ? 'P1' : alarm.level === 'L2' ? 'P2' : 'P3',
      input.assignee ?? null,
      `报警处置：${alarm.id}`,
      input.reason ?? ACTION_LABEL.assign,
      now,
    );
    return workOrderId;
  }
}
