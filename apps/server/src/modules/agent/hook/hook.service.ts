import { Injectable, Logger } from '@nestjs/common';
import type { Hook, HookContext, HookEvent } from './hook.interface';

/** 钩子服务：事件分发，支持自定义扩展（对齐 pre-tool/post-tool 等） */
@Injectable()
export class HookService {
  private readonly logger = new Logger(HookService.name);
  private readonly hooks = new Map<HookEvent, Hook[]>();

  register(hook: Hook): void {
    const list = this.hooks.get(hook.event) ?? [];
    list.push(hook);
    this.hooks.set(hook.event, list);
    this.logger.log(`hook registered: ${hook.name} @ ${hook.event}`);
  }

  /** 触发事件；任一 hook 阻断则整体阻断 */
  async fire(event: HookEvent, ctx: HookContext): Promise<{ allowed: boolean; reason?: string }> {
    for (const hook of this.hooks.get(event) ?? []) {
      const r = await hook.run(ctx);
      if (!r.allowed) {
        this.logger.warn(`hook blocked: ${hook.name} @ ${event}: ${r.reason}`);
        return r;
      }
    }
    return { allowed: true };
  }
}
