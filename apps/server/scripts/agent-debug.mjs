/**
 * Agent 全链路调试脚本（真实 LLM）
 * 用法：cd apps/server && node scripts/agent-debug.mjs
 * 直接走 Nest 应用上下文调 AgentService.chat，绕过 HTTP/SSE，打印所有 chunk。
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { AgentService } from '../dist/modules/agent/agent.service.js';

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['log', 'warn', 'error'] });
const agent = app.get(AgentService);

console.log('=== LLM 配置 ===');
console.log('PROVIDER =', process.env.LLM_PROVIDER ?? '(mock)');
console.log('MODEL    =', process.env.DOUBAO_MODEL ?? '(未设置)');
console.log('KEY      =', process.env.DOUBAO_API_KEY ? '已设置' : '未设置');

console.log('\n=== 开始生成（真实 LLM）===');
let n = 0;
for await (const chunk of agent.chat({
  tenantId: 't-demo',
  userId: 'u-1',
  projectId: 'proj-demo-a',
  sessionId: 's-debug-1',
  input: '帮我生成设备诊断大屏页面，包含设备故障列表、故障排名、故障统计、故障分类分级这4个模块，中间要有管网GIS地图',
  workspaceDir: '/tmp/ssai-ws',
})) {
  n += 1;
  if (chunk.type === 'text') console.log('[text]', (chunk.content ?? '').slice(0, 200));
  else if (chunk.type === 'tool_call') console.log('[tool_call]', chunk.toolCall?.name, JSON.stringify((chunk.toolCall?.args ?? '').slice(0, 200)));
  else if (chunk.type === 'done') console.log('[done] usage=', JSON.stringify(chunk.usage));
  else console.log('[other]', JSON.stringify(chunk).slice(0, 150));
  if (n > 60) { console.log('...截断（超过 60 chunk）'); break; }
}
console.log('总 chunk 数:', n);
await app.close();
