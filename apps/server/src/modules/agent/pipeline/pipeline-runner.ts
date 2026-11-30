import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { PipelineEvent, PipelineNodeId, PipelineNodeHandler, PipelineRun, PipelineStatus } from './pipeline.types';

const MAX_RUNS = 200;

/**
 * 极简状态图执行器。
 *
 * 为什么不上 LangGraph：我们只有一条装配流水线、节点就是现有工具，
 * 需要的只是「按节点推进 + 落盘检查点 + 停下来等人确认 + 失败回边」。
 * 这几件事 200 行就能做对，且零依赖、可离线部署；将来真要换 LangGraph，
 * 这里的 handler 签名与 node id 可直接平移。
 */
@Injectable()
export class PipelineRunner {
  private readonly logger = new Logger(PipelineRunner.name);
  readonly dir = path.resolve(process.cwd(), '.data/runs');

  constructor(private readonly handlers: Record<string, PipelineNodeHandler>) {
    fs.mkdirSync(this.dir, { recursive: true });
  }

  newRun(seed: Pick<PipelineRun, 'tenantId' | 'userId' | 'projectId' | 'workspaceDir' | 'input'> & { provider?: string }): PipelineRun {
    const now = new Date().toISOString();
    const run: PipelineRun = {
      runId: `run-${Date.now()}-${randomBytes(3).toString('hex')}`,
      tenantId: seed.tenantId,
      userId: seed.userId,
      projectId: seed.projectId,
      workspaceDir: seed.workspaceDir,
      input: seed.input,
      provider: seed.provider,
      mode: 'template',
      pages: [],
      nodes: [],
      next: 'intake',
      status: 'running',
      attempts: 0,
      confirmed: false,
      createdAt: now,
      updatedAt: now,
    };
    this.save(run);
    return run;
  }

  save(run: PipelineRun): void {
    run.updatedAt = new Date().toISOString();
    const file = path.join(this.dir, `${run.runId}.json`);
    fs.writeFileSync(file, JSON.stringify(run, null, 1));
    this.prune();
  }

  load(runId: string): PipelineRun | undefined {
    if (!/^run-\d+-[a-z0-9]{4,10}$/.test(runId)) return undefined;
    const file = path.join(this.dir, `${runId}.json`);
    if (!fs.existsSync(file)) return undefined;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')) as PipelineRun;
    } catch {
      return undefined;
    }
  }

  list(): Array<Pick<PipelineRun, 'runId' | 'projectId' | 'input' | 'status' | 'mode' | 'templateName' | 'updatedAt'>> {
    const files = fs.readdirSync(this.dir).filter((f) => f.startsWith('run-') && f.endsWith('.json'));
    const out = files
      .map((f) => this.load(f.replace(/\.json$/, '')))
      .filter((r): r is PipelineRun => Boolean(r))
      .map((r) => ({
        runId: r.runId,
        projectId: r.projectId,
        input: r.input,
        status: r.status,
        mode: r.mode,
        templateName: r.templateName,
        updatedAt: r.updatedAt,
      }));
    return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 30);
  }

  /** 执行到结束 / 中断为止，边跑边抛事件（SSE 直接消费） */
  async *execute(run: PipelineRun): AsyncGenerator<PipelineEvent> {
    let guard = 0;
    while (run.status === 'running') {
      guard += 1;
      if (guard > 30) {
        run.status = 'failed';
        run.lastError = '节点跳转次数超限（疑似回边死循环）';
        this.save(run);
        yield { type: 'error', message: run.lastError };
        return;
      }

      const node = run.next;
      if (!node || node === 'END') {
        run.status = 'done';
        run.summary = run.summary ?? this.summaryOf(run);
        this.save(run);
        yield { type: 'done', data: this.brief(run) };
        return;
      }

      const handler = this.handlers[node];
      if (!handler) {
        run.status = 'failed';
        run.lastError = `未注册的节点：${node}`;
        this.save(run);
        yield { type: 'error', message: run.lastError };
        return;
      }

      yield { type: 'node-start', node };
      let res: { next?: PipelineNodeId; status?: PipelineStatus; message?: string; interrupt?: boolean };
      try {
        res = await handler(run);
      } catch (e) {
        run.status = 'failed';
        run.lastError = (e as Error).message;
        run.nodes.push({ node, at: new Date().toISOString(), ok: false, message: run.lastError });
        this.save(run);
        yield { type: 'error', node, message: run.lastError };
        return;
      }

      run.nodes.push({ node, at: new Date().toISOString(), ok: res.status !== 'failed', message: res.message });
      if (res.message) yield { type: 'node-end', node, message: res.message };
      else yield { type: 'node-end', node };

      if (res.status) run.status = res.status;
      if (res.next) run.next = res.next;
      if (res.interrupt) run.status = 'waiting-human';
      this.save(run);

      if (res.interrupt) {
        yield { type: 'waiting', node, data: this.brief(run) };
        return;
      }
      if (run.status === 'failed') {
        yield { type: 'error', node, message: run.lastError ?? '流水线失败' };
        return;
      }
      if (run.status === 'done') {
        yield { type: 'done', data: this.brief(run) };
        return;
      }
    }
  }

  /** 人审确认后继续（把 confirmed 置真再跑） */
  async *resume(run: PipelineRun): AsyncGenerator<PipelineEvent> {
    if (run.status !== 'waiting-human') {
      yield { type: 'error', message: `当前状态 ${run.status} 不需要确认` };
      return;
    }
    run.confirmed = true;
    run.status = 'running';
    this.save(run);
    yield* this.execute(run);
  }

  brief(run: PipelineRun) {
    return {
      runId: run.runId,
      status: run.status,
      mode: run.mode,
      templateName: run.templateName,
      projectId: run.projectId,
      pages: run.pages.map((p) => ({ id: p.id, title: p.title, ok: p.ok, score: p.audit?.score, repairs: p.repairs })),
      attempts: run.attempts,
      summary: run.summary,
      nodes: run.nodes,
    };
  }

  private summaryOf(run: PipelineRun): string {
    const ok = run.pages.filter((p) => p.ok).length;
    return `${run.templateName ?? 'LLM'} 装配完成：${ok}/${run.pages.length} 页通过校验${run.attempts ? `，修复 ${run.attempts} 轮` : ''}`;
  }

  private prune(): void {
    try {
      const files = fs
        .readdirSync(this.dir)
        .filter((f) => f.startsWith('run-') && f.endsWith('.json'))
        .map((f) => ({ f, m: fs.statSync(path.join(this.dir, f)).mtimeMs }))
        .sort((a, b) => b.m - a.m);
      for (const item of files.slice(MAX_RUNS)) fs.unlinkSync(path.join(this.dir, item.f));
    } catch (e) {
      this.logger.warn(`runs prune failed: ${(e as Error).message}`);
    }
  }
}
