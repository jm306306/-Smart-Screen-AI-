import { Injectable, Logger } from '@nestjs/common';

/**
 * MCP Server —— 将资产/配置/生成能力以标准化协议暴露
 * 骨架阶段：本地工具路由；生产对接 @modelcontextprotocol/sdk（stdio/SSE 传输）。
 */
@Injectable()
export class McpServer {
  private readonly logger = new Logger(McpServer.name);

  /** 暴露给外部 Agent / IDE 的能力清单 */
  private readonly capabilities: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {};

  registerTool(name: string, handler: (args: Record<string, unknown>) => Promise<unknown>): void {
    this.capabilities[name] = handler;
    this.logger.log(`MCP tool registered: ${name}`);
  }

  listTools(): string[] {
    return Object.keys(this.capabilities);
  }

  async call(name: string, args: Record<string, unknown>): Promise<unknown> {
    const fn = this.capabilities[name];
    if (!fn) throw new Error(`MCP tool not found: ${name}`);
    return fn(args);
  }
}
