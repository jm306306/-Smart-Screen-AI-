import { Injectable, Logger } from '@nestjs/common';
import type { Tool, ToolContext } from './tool.interface';

/** 工具注册表：注册 / 检索 / 执行，统一做权限校验 */
@Injectable()
export class ToolRegistry {
  private readonly logger = new Logger(ToolRegistry.name);
  private readonly tools = new Map<string, Tool>();

  register(tool: Tool): void {
    this.tools.set(tool.name, tool);
    this.logger.log(`tool registered: ${tool.name} (permission=${tool.permission})`);
  }

  registerMany(tools: Tool[]): void {
    tools.forEach((t) => this.register(t));
  }

  get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  list(): Tool[] {
    return [...this.tools.values()];
  }

  /** 转成 LLM 可识别的函数定义（function calling schema） */
  toLlmSchema(): Array<{ name: string; description: string; parameters: Record<string, unknown> }> {
    return this.list().map((t) => ({
      name: t.name,
      description: t.description,
      parameters: t.schema as Record<string, unknown>,
    }));
  }

  /** 执行工具（由 Agent 编排调用，先经 Permission 校验） */
  async execute(ctx: ToolContext, name: string, args: Record<string, unknown>): Promise<unknown> {
    const tool = this.get(name);
    if (!tool) throw new Error(`tool not found: ${name}`);
    this.logger.log(`execute tool=${name} tenant=${ctx.tenantId}`);
    return tool.execute(ctx, args);
  }
}
