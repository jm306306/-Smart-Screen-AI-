import { Body, Controller, Get, Param, Post, Res, NotFoundException } from '@nestjs/common';
import { PipelineRunner } from './pipeline-runner';

interface AssembleBody {
  tenantId?: string;
  userId?: string;
  projectId: string;
  input: string;
  workspaceDir?: string;
  provider?: string;
}

/**
 * 装配流水线 HTTP 入口（与 /api/agent/chat 并列）
 *
 * POST /api/pipeline/assemble        启动一次装配（SSE 流式节点事件）
 * GET  /api/pipeline/runs            最近 30 次运行
 * GET  /api/pipeline/runs/:runId     单次运行状态（断点续跑前查询）
 * POST /api/pipeline/runs/:runId/resume  人审确认后继续
 */
@Controller('pipeline')
export class PipelineController {
  constructor(private readonly runner: PipelineRunner) {}

  @Post('assemble')
  async assemble(@Body() body: AssembleBody, @Res() res: any): Promise<void> {
    if (!body?.projectId || !body?.input) {
      res.status(400).json({ ok: false, message: 'projectId 与 input 必填' });
      return;
    }
    const run = this.runner.newRun({
      tenantId: body.tenantId ?? 'local-bjgd',
      userId: body.userId ?? 'local',
      projectId: body.projectId,
      input: body.input,
      workspaceDir: body.workspaceDir ?? '',
      provider: body.provider,
    });
    this.stream(res, this.runner.execute(run));
  }

  @Get('runs')
  list() {
    return { ok: true, runs: this.runner.list() };
  }

  @Get('runs/:runId')
  get(@Param('runId') runId: string) {
    const run = this.runner.load(runId);
    if (!run) throw new NotFoundException(`运行不存在：${runId}`);
    return { ok: true, run: this.runner.brief(run) };
  }

  @Post('runs/:runId/resume')
  async resume(@Param('runId') runId: string, @Res() res: any): Promise<void> {
    const run = this.runner.load(runId);
    if (!run) {
      res.status(404).json({ ok: false, message: `运行不存在：${runId}` });
      return;
    }
    this.stream(res, this.runner.resume(run));
  }

  private stream(res: any, events: AsyncIterable<unknown>): void {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    void (async () => {
      try {
        for await (const e of events) res.write(`data: ${JSON.stringify(e)}\n\n`);
      } catch (e) {
        res.write(`data: ${JSON.stringify({ type: 'error', message: (e as Error).message })}\n\n`);
      } finally {
        res.end();
      }
    })();
  }
}
