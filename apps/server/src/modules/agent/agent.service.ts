import { Injectable, Logger } from '@nestjs/common';
import { QueryEngine } from './query-engine/query-engine';
import type { ChatMessage, ChatChunk } from './query-engine/query-engine.interface';
import { ToolRegistry } from './tools/tool-registry';
import { SkillLoader } from './skills/skill-loader';
import { SessionService } from './session/session.service';
import { ContextCompressor } from './context/context-compressor';
import { MemoryService } from './memory/memory.service';
import { PermissionService } from './permission/permission.service';
import { HookService } from './hook/hook.service';
import { SubAgentService } from './subagent/subagent.service';
import { CommandService } from './command/command.service';
import { ConfigsService } from '../configs/configs.service';
import { AssetsService } from '../assets/assets.service';
import { PAGE_TEMPLATES, matchTemplate } from './templates/page-templates';
import { matchIndustryTemplate } from './templates/industry-templates';
import { recommendMarketPages } from '../studio/market-pages';

export interface AgentChatParams {
  tenantId: string;
  userId: string;
  projectId?: string;
  sessionId: string;
  input: string;
  workspaceDir: string;
  /** 指定 LLM Provider（mock / doubao / kimi），缺省按环境配置 */
  provider?: string;
}

/**
 * 主 Agent —— 编排层
 * 将 Query Engine / Tools / Skills / Session / Context / Memory / Permission / Hook / SubAgent 串成 ReAct 闭环。
 */
@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    private readonly queryEngine: QueryEngine,
    private readonly tools: ToolRegistry,
    private readonly skills: SkillLoader,
    private readonly sessions: SessionService,
    private readonly context: ContextCompressor,
    private readonly memory: MemoryService,
    private readonly permission: PermissionService,
    private readonly hooks: HookService,
    private readonly subAgent: SubAgentService,
    private readonly command: CommandService,
    private readonly configs: ConfigsService,
    private readonly assets: AssetsService,
  ) {}

  /** 处理一条用户输入（SSE 流式） */
  async *chat(params: AgentChatParams): AsyncIterable<ChatChunk> {
    // 缺省租户：前端未显式传时落到本地演示租户，保证 AI 生成的页面可被预览查询到
    const { sessionId, input, projectId, userId, workspaceDir } = params;
    const tenantId = params.tenantId ?? 'local-bjgd';

    // 1. Command 指令优先
    const cmdResult = this.command.parse(input, tenantId);
    if (cmdResult.text) {
      yield { type: 'text', content: cmdResult.text };
      yield { type: 'done', usage: { inputTokens: 0, outputTokens: 0 } };
      return;
    }

    // 2. 会话开始钩子
    const startOk = await this.hooks.fire('session-start', { tenantId, userId, projectId });
    if (!startOk.allowed) {
      yield { type: 'text', content: `已阻止：${startOk.reason}` };
      yield { type: 'done', usage: { inputTokens: 0, outputTokens: 0 } };
      return;
    }

    // 3. 组装消息：system（技能 + 记忆）+ 会话历史 + 当前输入
    const session = this.sessions.get(sessionId);
    const memories = await this.memory.retrieve(tenantId, input);
    // 意图分流：
    //   templateIntent —— 行业模板一键生成（"按模板/标准版/直接生成/来个XX页"），注入高频页面模板骨架，最快出标准版再微调
    //   editIntent —— 修改已有页面（改/换/调整/删…），注入现有配置增量修改、同 id 覆盖
    //   newPageIntent —— 新增页面（加一个X页/再生成/新增…），注入项目已有页面清单，要求生成新页面（新 id + 对应 menuKey），不得覆盖已有页面
    const templateIntent =
      /(按模板|标准版|一键生成|直接生成|来个|来一个|按标准|模板生成|模板做).{0,6}(首页|总览|运行监视|视频监视|设备诊断|综合安防|大屏|页面|页)|(首页|总览|运行监视|视频监视|设备诊断|综合安防|大屏).{0,4}(模板|标准版|标准)/.test(
        input,
      );
    const editIntent = /(改|修改|换成|替换|调整|删|去掉|重做|变成|改成|变为)/.test(input);
    const newPageIntent =
      /(加一个|新增|再生成|再做一个|再建|多一个|添加|再给我|帮我生成|生成一个|建一个).{0,8}(页面|页|大屏|系统)|(再|继续|接着)(生成|做一个)/.test(input);
    // 模板优先：命中"模板"则不再走改稿/新增逻辑
    const template = templateIntent
      ? PAGE_TEMPLATES.find(
          (t) =>
            input.includes(t.title) ||
            input.includes(t.menuKey) ||
            (t.menuKey === 'home' && /(首页|总览)/.test(input)) ||
            (t.menuKey === 'run' && /(运行|生产运行)/.test(input)) ||
            (t.menuKey === 'video' && /(视频|监控)/.test(input)) ||
            (t.menuKey === 'diagnosis' && /(设备诊断|诊断)/.test(input)) ||
            (t.menuKey === 'security' && /(综合安防|安防)/.test(input)),
        )
      : undefined;
    let editContext = '';
    // P1 · 行业模板匹配：用户说"做个智慧交通/水务/电力工厂…" → 注入行业级模板（主题/菜单/首页骨架/项目名）
    const industryTpl = matchIndustryTemplate(input);
    if (projectId) {
      try {
        const pages = this.configs.listPages(tenantId, projectId);
        if (industryTpl) {
          const menu = pages
            .map((p) => {
              const pg = p.page as { id?: string; title?: string; menuKey?: string };
              return `${pg.id}（${pg.title ?? ''}${pg.menuKey ? `, 菜单=${pg.menuKey}` : ''}）`;
            })
            .join('；');
          const homeJson = JSON.stringify(industryTpl.home ?? {});
          editContext =
            `\n\n[行业模板模式] 用户希望按「${industryTpl.name}」行业标准模板生成整套大屏。请严格采用以下行业模板规格：\n` +
            `- 项目名建议：${industryTpl.projectName}\n` +
            `- 主题 theme=${industryTpl.theme}（布局 layout=${industryTpl.layout}，配比 ratio=${industryTpl.ratio}）\n` +
            `- 头部菜单（menuKey: label）：${(industryTpl.menu ?? []).map((m) => `${m.key}:${m.label}`).join('、')}\n` +
            `- 首页骨架（home.regions 通用组件，可直接引用）：${homeJson}\n` +
            `当前项目 ${projectId} 已有页面：${menu || '(无)'}\n` +
            `要求：AI 按该行业模板生成项目级页面——首先生成首页（page.menuKey=home，id 建议 page-${industryTpl.key}-home），主题/布局/配比与模板一致；再按菜单依次生成各功能页（每页一个唯一 page.id，不重复、不覆盖已有页）；所有页面可直接调用 config_generate 保存；若用户只要一个页面，就只生成对应菜单页。`;
        } else if (template) {
          // 模板模式：注入模板骨架 + 项目已有页面清单（避免 menuKey 冲突），要求 AI 按项目微调后 config_generate 保存
          const menu = pages
            .map((p) => {
              const pg = p.page as { id?: string; title?: string; menuKey?: string };
              return `${pg.id}（${pg.title ?? ''}${pg.menuKey ? `, 菜单=${pg.menuKey}` : ''}）`;
            })
            .join('；');
          const tplJson = JSON.stringify(template.page);
          editContext =
            `\n\n[行业模板模式] 用户希望按行业标准模板快速生成「${template.title}」页面。模板骨架如下（可安全引用的通用组件与绑定）：\n` +
            tplJson +
            `\n当前项目 ${projectId} 已有页面：${menu || '(无)'}\n` +
            `要求：基于模板骨架输出【完整的页面配置】——page.id 必须唯一（建议 ${template.key}-${Date.now().toString(36).slice(-4)}），不得与已有页面重复；page.title 按项目语境可加前缀（如"XX智慧管网${template.title}"），page.menuKey 保持 ${template.menuKey}（同一菜单只允许一个页面，若已有同菜单页面请改用其他菜单或提示用户）；保持模板的 regions 结构（可微调模块标题/图表类型/统计数据，使其贴合项目行业）；直接调用 config_generate 保存。`;
        } else if (newPageIntent && !editIntent && pages.length) {
          // 新增页面模式：只注入页面清单（标题/id/menuKey），不注入完整配置，避免误导模型"改旧页"
          const menu = pages
            .map((p) => {
              const pg = p.page as { id?: string; title?: string; menuKey?: string };
              return `${pg.id}（${pg.title ?? ''}${pg.menuKey ? `, 菜单=${pg.menuKey}` : ''}）`;
            })
            .join('；');
          editContext =
            `\n\n[新增页面模式] 用户希望为项目新增一个页面（不是修改已有页面）。当前项目 ${projectId} 已有页面：${menu}\n` +
            `要求：生成一个【全新的页面配置】：page.id 必须唯一（不得与上述已有页面 id 重复）；若用户指定了菜单（如"运行监视/视频监视/设备诊断/综合安防"），page.menuKey 用对应值（home/run/video/diagnosis/security），同一菜单只允许一个页面；不要改动、不要输出已有页面。直接调用 config_generate 保存新页面。`;
        } else if (editIntent && pages.length) {
          // 只注入与用户提及最相关的目标页面（按标题/id/menuKey 匹配），控制上下文长度、提升改稿速度与准确率
          const targets = pages.filter((p) => {
            const pg = p.page as { title?: string; id?: string; menuKey?: string };
            return (pg.title && input.includes(pg.title)) || (pg.id && input.includes(pg.id)) || (pg.menuKey && input.includes(pg.menuKey));
          });
          const chosen = targets.length ? targets : pages;
          const serialized = JSON.stringify(chosen.map((p) => p.page));
          editContext =
            `\n\n[修改模式] 用户希望对已有页面做修改（不是新设计）。当前项目 ${projectId} 的目标页面配置：\n` +
            (serialized.length > 10_000 ? `${serialized.slice(0, 10_000)}\n…（配置过长已截断，保留未提及页面原样）` : serialized) +
            `\n要求：基于现有配置输出【修改后的完整新页面配置】：只改动用户提到的模块/字段，未提及的保持原样；page.id 与要修改的页面保持一致（同 id 覆盖保存）；直接调用 config_generate 保存新配置。`;
        }
      } catch (e) {
        this.logger.warn(`[page-context] 加载已有页面失败: ${(e as Error).message}`);
      }
    }
    const marketPages = recommendMarketPages(input);
    const marketContext = `\n[市场页面建议] 平台根据行业和业务关键词推荐：${marketPages.map((p) => `${p.title}（${p.purpose}）`).join('、')}。请结合用户需求选择页面，不要机械生成固定五页；中心区域必须保留 GIS/场景地图。`;
    const systemPrompt =
      `你是"大屏装配 Agent"，负责把自然语言需求组装成可运行的大屏项目配置。\n` +
      `当前项目：${projectId ?? '(未指定)'}，租户：${tenantId}\n` +
      `记忆：${memories.map((m) => m.content).join('；') || '(无)'}\n` +
      this.skills.buildSystemPrompt(input) +
      editContext + marketContext;

    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...(session?.messages ?? []).map((m) => ({ role: m.role as ChatMessage['role'], content: m.content })),
      { role: 'user', content: input },
    ];

    // 4. Context 压缩（超阈值）
    let msgs = this.context.compactToolMessages(messages);
    if (this.context.shouldCompact(msgs)) msgs = this.context.truncate(msgs);

    // 5. ReAct 循环
    const ctx = {
      tenantId,
      userId,
      projectId,
      sessionId,
      workspaceDir,
      requestId: sessionId,
    };

    let guard = 0;
    let finalText = '';
    let usage = { inputTokens: 0, outputTokens: 0 };
    /** 是否已通过 config_generate 成功落库（避免最终文本兜底重复保存） */
    let configSaved = false;

    // 多轮 ReAct：每轮发起一次 LLM 调用；若本轮出现工具调用，执行后带结果进入下一轮，直到模型不再调用工具
    let round = 0;
    /** 文本兜底：部分模型对大 JSON 函数参数生成不稳定，把完整配置写在回复 ```json 代码块中；
     * 编排层检测到 config_* 工具参数缺失时，从本轮文本提取 JSON 自动补参（框架级自我修复）。
     * 支持截断修复：模型输出被 max_tokens 截断时，取"最长可解析完整对象"。 */
    const tryParseJson = (s: string): Record<string, unknown> | null => {
      if (!s || s.length < 20) return null;
      try {
        const obj = JSON.parse(s);
        return obj && typeof obj === 'object' ? (obj as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    };
    /** 截断 JSON 修复：模型输出被 max_tokens 截断时，按括号栈补全缺失的闭合符 */
    const closeBrackets = (s: string): string => {
      const stack: string[] = [];
      let inStr = false;
      let esc = false;
      for (const ch of s) {
        if (inStr) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') inStr = true;
        else if (ch === '{') stack.push('}');
        else if (ch === '[') stack.push(']');
        else if (ch === '}' || ch === ']') stack.pop();
      }
      return s + stack.reverse().join('');
    };
    const extractJsonFromText = (text: string): Record<string, unknown> | null => {
      if (!text) return null;
      const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
      const candidate = fence ? fence[1] : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
      const direct = tryParseJson(candidate);
      if (direct) return direct;
      // 截断修复 1：补全缺失闭合符（对象/数组中间被截断时，尾部补 } ]）
      const closed = tryParseJson(closeBrackets(candidate));
      if (closed) return closed;
      // 截断修复 2：从后往前按完整对象闭合点截断（最多 300 次），找最长可解析前缀
      let idx = candidate.lastIndexOf('}');
      let tries = 0;
      while (idx > 0 && tries < 300) {
        const o = tryParseJson(candidate.slice(0, idx + 1));
        if (o) return o;
        idx = candidate.lastIndexOf('}', idx - 1);
        tries += 1;
      }
      // 截断修复 3：按行回退（处理对象内部截断），再尝试
      const lines = candidate.split('\n');
      for (let cut = 1; cut <= Math.min(60, lines.length - 1); cut += 1) {
        const o = tryParseJson(lines.slice(0, lines.length - cut).join('\n'));
        if (o) return o;
      }
      return null;
    };
    const maxRounds = 20;
    for (;;) {
      round += 1;
      if (round > maxRounds) {
        yield { type: 'text', content: '[达到推理轮数上限，已停止]' };
        break;
      }

      let sawToolCall = false;
      let roundText = '';
      for await (const chunk of this.queryEngine.chat(
        { messages: msgs, tools: this.tools.toLlmSchema(), cacheKey: sessionId, maxTokens: 16_000, provider: params.provider },
      )) {
        if (chunk.type === 'text') {
          finalText += chunk.content ?? '';
          roundText += chunk.content ?? '';
          yield chunk;
          continue;
        }
        if (chunk.type === 'tool_call' && chunk.toolCall) {
          const tc = chunk.toolCall;
          const tool = this.tools.get(tc.name);
          if (!tool) continue;

          // 安全解析工具参数（模型可能产出非法 JSON）
          let toolArgs: Record<string, unknown> = {};
          try {
            toolArgs = JSON.parse(tc.args || '{}');
          } catch {
            toolArgs = {};
          }

          // 文本兜底补参：config_* 工具参数缺失/空对象时，从本轮回复文本提取 JSON 代码块
          const needPayload = tc.name === 'config_generate' || tc.name === 'ui_audit' || tc.name === 'config_validate';
          const missingPayload =
            (tc.name === 'config_generate' && !toolArgs.page) ||
            ((tc.name === 'ui_audit' || tc.name === 'config_validate') && !toolArgs.config);
          if (needPayload && missingPayload) {
            const payload = extractJsonFromText(roundText);
            if (payload) {
              if (tc.name === 'config_generate') {
                toolArgs.page = payload;
                if (!toolArgs.projectId) toolArgs.projectId = projectId;
              } else {
                toolArgs.config = payload;
              }
              this.logger.log(
                `[tool-fallback] ${tc.name} 参数缺失，已从回复文本提取 JSON 补参（${JSON.stringify(payload).slice(0, 80)}…）`,
              );
            }
          }

          this.logger.log(
            `[tool] ${tc.name} args=${JSON.stringify(toolArgs).slice(0, 200)} id=${tc.id}`,
          );

          // Permission 校验
          const perm = this.permission.evaluate({ level: tool.permission });
          if (perm.action === 'deny') {
            yield { type: 'text', content: `工具 ${tc.name} 被拒绝：${perm.reason}` };
            continue;
          }
          // 人工在环（ask）：骨架阶段直接拒绝并要求确认
          if (perm.action === 'ask') {
            yield { type: 'text', content: `需人工确认后执行：${tc.name}（${perm.reason}）` };
            continue;
          }

          // pre-tool 钩子
          const pre = await this.hooks.fire('pre-tool', {
            tenantId, userId, projectId, toolName: tc.name, args: toolArgs,
          });
          if (!pre.allowed) {
            yield { type: 'text', content: `工具 ${tc.name} 被钩子阻断：${pre.reason}` };
            continue;
          }

          yield { type: 'tool_call', name: tc.name, args: toolArgs };

          const result = await tool.execute(ctx, toolArgs);
          this.logger.log(
            `[tool-result] ${tc.name} => ${JSON.stringify(result).slice(0, 200)}`,
          );
          await this.hooks.fire('post-tool', {
            tenantId, userId, projectId, toolName: tc.name, result,
          });
          // 工具执行轨迹（前端对话窗展示 AI 工作过程）
          const resAny = result as Record<string, unknown>;
          const toolOk =
            resAny.ok !== undefined ? !!resAny.ok : resAny.pass !== undefined ? resAny.pass === true : true;
          yield {
            type: 'tool_result',
            name: tc.name,
            ok: toolOk,
            summary:
              (result as { message?: string } | undefined)?.message ??
              (resAny.total != null ? `命中 ${resAny.total} 条` : undefined) ??
              (resAny.pass === true ? '通过' : undefined),
          };
          // 页面配置生成成功 → 通知前端刷新预览（对话装配工作台左侧实时渲染）
          if (tc.name === 'config_generate' && (result as { ok?: boolean })?.ok) {
            configSaved = true;
            // P1 · 资产自动沉淀：把新生成的组件/接口/页面模式回收进资产库（幂等），越用越聪明
            try {
              let pageObj: unknown = toolArgs.page;
              if (typeof pageObj === 'string') {
                try { pageObj = JSON.parse(pageObj); } catch { pageObj = null; }
              }
              if (pageObj && typeof pageObj === 'object') {
                this.assets.sinkPage(pageObj as Record<string, unknown>, tenantId, String(projectId ?? ''));
              }
            } catch (e) {
              this.logger.warn(`[asset-sink] 沉淀失败: ${(e as Error).message}`);
            }
            yield {
              type: 'config_saved',
              key: (result as { id?: string })?.id,
              projectId,
              audit: (result as { audit?: { pass: boolean; score: number; issues: Array<{ severity: string; message: string }> } })?.audit,
            };
          }
          // 工具结果回填，标记本轮有工具调用（进入下一轮继续推理）
          msgs.push({ role: 'tool', content: JSON.stringify(result), toolCallId: tc.id });
          msgs.push({ role: 'user', content: `工具 ${tc.name} 已执行，请根据结果继续。` });
          sawToolCall = true;
          guard += 1;
          if (guard > 20) {
            yield { type: 'text', content: '[达到工具调用上限，已停止]' };
            break;
          }
          continue;
        }
        if (chunk.type === 'done' && chunk.usage) usage = chunk.usage;
      }

      // 本轮无工具调用 → 模型已给出最终答复，结束
      if (!sawToolCall || guard > 20) break;
    }

    // 6a. 最终文本兜底：模型直接把完整页面配置写在回复里（未走工具）时，自动落库
    //     部分模型对大 JSON 函数参数生成不稳定，采用"文本代码块输出配置"的稳定路径。
    if (!configSaved) {
      const payload = extractJsonFromText(finalText);
      const looksLikePage =
        payload && Array.isArray(payload.regions) && payload.regions.length > 0 && typeof payload.id === 'string' && typeof payload.title === 'string';
      if (looksLikePage) {
        try {
          const tool = this.tools.get('config_generate');
          if (tool) {
            const result = await tool.execute(ctx, { projectId, page: payload as never });
            this.logger.log(
              `[final-fallback] 从最终回复提取页面配置并落库 => ${JSON.stringify(result).slice(0, 160)}`,
            );
            if ((result as { ok?: boolean })?.ok) {
              configSaved = true;
              // P1 · 资产自动沉淀
              try {
                this.assets.sinkPage(payload as Record<string, unknown>, tenantId, String(projectId ?? ''));
              } catch (e) {
                this.logger.warn(`[asset-sink] 沉淀失败: ${(e as Error).message}`);
              }
              yield { type: 'config_saved', key: (result as { id?: string })?.id, projectId };
              yield { type: 'text', content: '\n\n✅ 已自动提取你输出的页面配置并保存，左侧预览已刷新。' };
            }
          }
        } catch (err) {
          this.logger.warn(`[final-fallback] 自动落库失败: ${(err as Error).message}`);
        }
      }
    }

    // 6. 记录会话与长期记忆
    this.sessions.append(sessionId, 'user', input);
    this.sessions.append(sessionId, 'assistant', finalText);
    yield { type: 'done', usage };
  }

  /**
   * 多 LLM 效果评估（P1 · 多模型对比）：
   * 同一需求分别交给多个 provider 完整跑一轮装配，各自独立会话（互不串上下文），
   * 收集每个 provider 的最终页面配置 + 自检审计评分，供用户对比采纳。
   * 返回结构化 JSON（非 SSE）。
   */
  async compare(params: AgentChatParams & { providers?: string[] }): Promise<{
    ok: boolean;
    results: Array<{
      provider: string;
      available: boolean;
      ok: boolean;
      score: number | null;
      pass: boolean | null;
      issues: Array<{ severity: string; message: string }>;
      pageId: string | null;
      page: unknown;
      text: string;
      error?: string;
    }>;
  }> {
    const providers = params.providers?.length ? params.providers : ['doubao', 'kimi'];
    const results: Awaited<ReturnType<AgentService['compare']>>['results'] = [];
    for (const provider of providers) {
      // 独立会话：避免 provider 间历史串扰；不污染用户原会话
      const sid = `${params.sessionId}-cmp-${provider}`;
      const res: (typeof results)[number] = {
        provider,
        available: true,
        ok: false,
        score: null,
        pass: null,
        issues: [],
        pageId: null,
        page: null,
        text: '',
      };
      try {
        for await (const chunk of this.chat({ ...params, sessionId: sid, provider })) {
          if (chunk.type === 'text') res.text += chunk.content ?? '';
          if (chunk.type === 'config_saved') {
            res.ok = true;
            res.pageId = chunk.key ?? null;
            if (chunk.audit) {
              res.score = chunk.audit.score;
              res.pass = chunk.audit.pass;
              res.issues = chunk.audit.issues ?? [];
            }
          }
        }
        // 若走了最终文本兜底（无 config_saved），从文本提取页面配置
        if (!res.pageId) {
          const m = res.text.match(/```(?:json)?\s*([\s\S]*?)```/);
          if (m) {
            try {
              res.page = JSON.parse(m[1]);
              res.ok = true;
            } catch {
              /* ignore */
            }
          }
        } else {
          // 从已落库配置回读页面，供工作台预览/采纳
          try {
            const item = this.configs.getPage(params.tenantId ?? 'local-bjgd', String(params.projectId ?? ''), res.pageId);
            res.page = item?.page ?? null;
          } catch {
            /* ignore */
          }
        }
      } catch (e) {
        res.error = (e as Error).message;
      }
      results.push(res);
      this.logger.log(`[compare] ${provider} => score=${res.score} ok=${res.ok} err=${res.error ?? '-'}`);
    }
    return { ok: true, results };
  }
}
