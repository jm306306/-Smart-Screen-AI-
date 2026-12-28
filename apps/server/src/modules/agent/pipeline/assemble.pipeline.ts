import { Injectable, Logger } from '@nestjs/common';
import { safeValidatePage, auditPage } from '@ssai/core-schema';
import { QueryEngine } from '../query-engine/query-engine';
import { ConfigsService } from '../../configs/configs.service';
import { matchIndustryTemplate } from '../templates/industry-templates';
import type { PipelineNodeHandler, PipelinePage, PipelineRun } from './pipeline.types';

/** 修复回边上限：超过就带问题继续落库，交给人审，避免烧 token */
const MAX_REPAIR_ROUNDS = 2;

/** 从模型输出里取 JSON（围栏 / 前后噪声 / 尾逗号） */
function extractJson(text: string): Record<string, unknown> | undefined {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence ? fence[1] : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  const core = body.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1');
  try {
    return JSON.parse(core) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

/** 生成页面的中心区域必须是可交互 GIS 或行业场景，避免模型漏掉大屏主视觉。 */
function ensureCenterGis(page: Record<string, unknown>) {
  const regions = Array.isArray(page.regions) ? [...page.regions] as Array<Record<string, unknown>> : [];
  const center = regions.find((region) => region.zone === 'center');
  if (center && /(map|scene|gis)/i.test(String(center.component ?? ''))) return page;
  const fallback = { id: 'center-gis', zone: 'center', component: 'FreeMap', title: '业务 GIS 一张图', options: { center: [116.4, 39.9], zoom: 7 } };
  const next = center ? regions.map((region) => region === center ? { ...fallback, id: String(region.id ?? 'center-gis'), title: String(region.title ?? fallback.title) } : region) : [...regions, fallback];
  return { ...page, regions: next };
}

/**
 * 装配流水线节点。
 *
 * intake → skeleton → validate ─(不过)→ repair ─┐
 *                       └─(通过)──────────────→ preview → publish(人审)
 *
 * 模板路径零 token：行业模板直接产出 5 页；
 * LLM 路径只在没命中模板时生成、以及校验失败时修复。
 */
@Injectable()
export class AssemblePipeline {
  private readonly logger = new Logger(AssemblePipeline.name);

  constructor(
    private readonly engine: QueryEngine,
    private readonly configs: ConfigsService,
  ) {}

  handlers(): Record<string, PipelineNodeHandler> {
    return {
      intake: (run) => this.intake(run),
      skeleton: (run) => this.skeleton(run),
      validate: (run) => this.validate(run),
      repair: (run) => this.repair(run),
      preview: (run) => this.preview(run),
      publish: (run) => this.publish(run),
    };
  }

  /** 1. 需求入场：命中行业模板则走确定性路径，否则走 LLM */
  private async intake(run: PipelineRun): Promise<{ next: 'skeleton'; message: string }> {
    const tpl = matchIndustryTemplate(run.input);
    if (tpl) {
      run.mode = 'template';
      run.templateKey = tpl.key;
      run.templateName = tpl.name;
      run.pages = [
        { id: `page-${tpl.key}-home`, title: tpl.home.title, menuKey: 'home', layout: tpl.layout, ok: false, repairs: 0 },
        ...(tpl.subPages ?? []).map<PipelinePage>((sp) => ({
          id: `page-${tpl.key}-${sp.menuKey}`,
          title: sp.title,
          menuKey: sp.menuKey,
          layout: sp.layout,
          ok: false,
          repairs: 0,
        })),
      ];
      run.next = 'skeleton';
      return { next: 'skeleton', message: `命中行业模板「${tpl.name}」，共 ${run.pages.length} 页` };
    }

    run.mode = 'llm';
    run.pages = [{ id: `page-${Date.now().toString(36)}-home`, title: '总览', menuKey: 'home', layout: 'screen-main', ok: false, repairs: 0 }];
    run.next = 'skeleton';
    return { next: 'skeleton', message: '未命中行业模板，改由 LLM 生成单页骨架' };
  }

  /** 2. 生成骨架：模板路径直接铺页面配置；LLM 路径调一次模型 */
  private async skeleton(run: PipelineRun): Promise<{ next: 'validate' | 'END'; status?: 'failed'; message: string }> {
    if (run.mode === 'template') {
      const tpl = matchIndustryTemplate(run.input);
      if (!tpl) {
        run.status = 'failed';
        run.lastError = '模板在骨架阶段丢失（内部状态不一致）';
        return { next: 'END', status: 'failed', message: run.lastError };
      }
      const menu = tpl.menu ?? [];
      for (const plan of run.pages) {
        const sp = (tpl.subPages ?? []).find((x) => x.menuKey === plan.menuKey);
        const regions = plan.menuKey === 'home' ? tpl.home.regions : sp?.regions ?? [];
        plan.page = {
          id: plan.id,
          title: plan.menuKey === 'home' ? tpl.home.title : plan.title,
          menuKey: plan.menuKey,
          menu,
          layout: plan.layout,
          theme: tpl.theme,
          regions,
        } as Record<string, unknown>;
      }
      return { next: 'validate', message: `按「${tpl.name}」铺好 ${run.pages.length} 页` };
    }

    const page = await this.askJson(run, [
      '生成一个大屏首页配置，只输出 JSON，不要解释。',
      '结构：{"id","title","menuKey":"home","layout":"screen-main","theme":"tech-blue","regions":[...]}',
      'regions 每个：{"id","title","zone":"left-top|left-middle|left-bottom|center|right-top|right-middle|right-bottom|bottom","component","options"}',
      'component 取值：FreeStatCard / FreeChart / FreeTable / FreeText / FreeMap / IndustryScene；FreeChart 的 options 形如 {"chartType":"line|bar|pie","series":[{"name","data":[...]}]}。',
      '左右各 3 个、底部 1~2 个、center 必须是 FreeMap 或 IndustryScene，且地图要有 center 和 zoom。数据用内联 mock，数值用 number。',
      `需求：${run.input}`,
    ].join('\n'));

    if (!page) {
      run.status = 'failed';
      run.lastError = 'LLM 未能产出合法 JSON（可重试或改用行业模板）';
      return { next: 'END', status: 'failed', message: run.lastError };
    }
    run.pages[0].page = ensureCenterGis({ ...page, id: run.pages[0].id, menuKey: 'home' });
    return { next: 'validate', message: 'LLM 已生成首页骨架' };
  }

  /** 3. 校验：Schema + UI 审计，决定是否进修复回边 */
  private async validate(run: PipelineRun): Promise<{ next: 'repair' | 'preview'; message: string }> {
    for (const p of run.pages) {
      if (!p.page) {
        p.ok = false;
        p.errors = ['缺少页面配置'];
        continue;
      }
      const v = safeValidatePage(p.page as never);
      if (!v.ok) {
        p.ok = false;
        p.errors = (v.error ?? []).slice(0, 6).map((e: { path?: string; message?: string }) => `${e.path ?? ''} ${e.message ?? ''}`.trim());
        p.audit = undefined;
        continue;
      }
      p.page = ensureCenterGis(v.data as Record<string, unknown>);
      p.ok = true;
      p.errors = undefined;
      try {
        const rep = auditPage(p.page as never);
        p.audit = { pass: rep.pass, score: rep.score, issues: (rep.issues ?? []).slice(0, 6) };
      } catch {
        p.audit = undefined;
      }
    }
    const bad = run.pages.filter((p) => !p.ok);
    if (!bad.length) return { next: 'preview', message: `${run.pages.length} 页全部通过 Schema 校验` };
    if (run.attempts >= MAX_REPAIR_ROUNDS) {
      return { next: 'preview', message: `${bad.length} 页仍有问题，已达修复上限，带问题进入预览` };
    }
    return { next: 'repair', message: `${bad.length} 页校验失败，进入修复（第 ${run.attempts + 1} 轮）` };
  }

  /** 4. 修复回边：一次只修一页，修完回 validate 重新判定 */
  private async repair(run: PipelineRun): Promise<{ next: 'validate' | 'preview'; message: string }> {
    const target = run.pages.find((p) => !p.ok && p.page && p.repairs < MAX_REPAIR_ROUNDS);
    if (!target || !target.page) {
      return { next: 'preview', message: '没有可修复的页面，直接进入预览' };
    }
    run.attempts += 1;
    target.repairs += 1;

    const fixed = await this.askJson(run, [
      '下面这份大屏页面配置没通过 Schema 校验。请只输出修正后的完整 JSON，不要解释，不要删减模块。',
      `校验错误：${(target.errors ?? []).join('；')}`,
      '原配置：',
      JSON.stringify(target.page),
    ].join('\n'));

    if (!fixed) {
      this.logger.warn(`[pipeline] ${run.runId} 修复 ${target.id} 失败：模型未返回 JSON`);
      return { next: 'validate', message: `${target.id} 修复未产出 JSON，回校验再试` };
    }
    target.page = { ...fixed, id: target.id, menuKey: target.menuKey };
    target.ok = false;
    return { next: 'validate', message: `已重写 ${target.id}，回到校验` };
  }

  /** 5. 预览：把通过校验的页面写入 configs（同 id 覆盖，重跑幂等） */
  private async preview(run: PipelineRun): Promise<{ next: 'publish' | 'END'; status?: 'failed'; message: string }> {
    let written = 0;
    for (const p of run.pages) {
      if (!p.page) continue;
      try {
        this.configs.savePage(run.tenantId, run.projectId, p.page);
        p.ok = true;
        written += 1;
      } catch (e) {
        p.ok = false;
        p.errors = [(e as Error).message];
      }
    }
    if (!written) {
      run.status = 'failed';
      run.lastError = '没有任何页面写入成功';
      return { next: 'END', status: 'failed', message: run.lastError };
    }
    return { next: 'publish', message: `已写入 ${written} 页到项目 ${run.projectId}，等待确认` };
  }

  /** 6. 发布确认：第一次进来自停，人工确认后才结束 */
  private async publish(run: PipelineRun): Promise<{ next: 'END'; status?: 'done'; message: string; interrupt?: boolean }> {
    if (!run.confirmed) {
      run.summary = this.summary(run);
      return { next: 'END', message: '已就绪，等待人工确认后结束', interrupt: true };
    }
    run.summary = this.summary(run);
    run.status = 'done';
    return { next: 'END', status: 'done', message: run.summary };
  }

  private summary(run: PipelineRun): string {
    const ok = run.pages.filter((p) => p.ok).length;
    const avg = Math.round(
      run.pages.filter((p) => p.audit).reduce((s, p) => s + (p.audit?.score ?? 0), 0) /
        Math.max(1, run.pages.filter((p) => p.audit).length),
    );
    return `${run.templateName ?? 'LLM'} 装配完成：${ok}/${run.pages.length} 页可用，UI 评分均值 ${avg}${run.attempts ? `，修复 ${run.attempts} 轮` : ''}`;
  }

  /** 单次模型调用：只收文本、只取 JSON */
  private async askJson(run: PipelineRun, prompt: string): Promise<Record<string, unknown> | undefined> {
    let text = '';
    for await (const chunk of this.engine.chat({
      provider: run.provider,
      messages: [
        { role: 'system', content: '你是大屏装配引擎，只输出 JSON，不输出解释文字。' },
        { role: 'user', content: prompt },
      ],
      maxTokens: 12_000,
      cacheKey: run.runId,
    })) {
      if (chunk.type === 'text') text += chunk.content ?? '';
    }
    return extractJson(text);
  }
}
