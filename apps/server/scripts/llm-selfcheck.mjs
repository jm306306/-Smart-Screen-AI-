/**
 * LLM 连通性自检脚本（不依赖 Nest 运行时，纯 Node 直接调 API）
 *
 * 用法：
 *   1. 在 apps/server/.env 填入 LLM_PROVIDER 与对应 Key（DOUBAO_API_KEY 或 KIMI_API_KEY）
 *   2. 运行：node apps/server/scripts/llm-selfcheck.mjs
 *
 * 输出：provider / 状态码 / 模型 / 回答（验证 Key 与网络连通性）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, '../.env');

// 读取 .env（极简解析，足够本脚本用）
const env = {};
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} else {
  console.error('未找到 apps/server/.env，请先 cp .env.example .env 并填入 Key');
  process.exit(1);
}

const provider = (env.LLM_PROVIDER || 'mock').toLowerCase();

if (provider === 'mock') {
  console.log('当前 LLM_PROVIDER=mock（未启用真实模型）。请把 .env 中 LLM_PROVIDER 改为 doubao 或 kimi 并填 Key。');
  process.exit(0);
}

const PROFILE = {
  doubao: {
    apiKey: env.DOUBAO_API_KEY || '',
    baseUrl: (env.DOUBAO_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3').replace(/\/$/, ''),
    model: env.DOUBAO_MODEL || 'doubao-1.5-pro-256k',
    label: '豆包 Doubao',
  },
  kimi: {
    apiKey: env.KIMI_API_KEY || '',
    baseUrl: (env.KIMI_BASE_URL || 'https://api.moonshot.cn/v1').replace(/\/$/, ''),
    model: env.KIMI_MODEL || 'moonshot-v1-32k',
    label: 'Kimi（月之暗面）',
  },
};

const p = PROFILE[provider];
if (!p) {
  console.error(`未知 LLM_PROVIDER="${provider}"（可选 mock | doubao | kimi）`);
  process.exit(1);
}
if (!p.apiKey) {
  console.error(`缺少 ${provider === 'doubao' ? 'DOUBAO_API_KEY' : 'KIMI_API_KEY'}，请在 apps/server/.env 中填写。`);
  process.exit(1);
}

console.log(`正在自检 ${p.label}（模型 ${p.model}，端点 ${p.baseUrl}）...`);

const started = Date.now();
try {
  const res = await fetch(`${p.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.apiKey}` },
    body: JSON.stringify({
      model: p.model,
      messages: [{ role: 'user', content: '你好，请只回复：连通正常' }],
      max_tokens: 16,
      stream: false,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.error(`✗ HTTP ${res.status}`);
    console.error(`  响应：${text.slice(0, 400)}`);
    console.error('\n常见原因：');
    console.error('  - 401/403：Key 错误、未开通模型、或模型名（DOUBAO_MODEL）与实际不一致');
    console.error('  - 429：限流/额度不足');
    console.error('  - 404/400：端点或模型名错误');
    process.exit(1);
  }

  const data = await res.json();
  const answer = data?.choices?.[0]?.message?.content ?? '(无回答)';
  const used = data?.usage ?? {};
  console.log(`✓ 连通正常（${Date.now() - started}ms）`);
  console.log(`  模型：${data?.model ?? p.model}`);
  console.log(`  回答：${answer}`);
  console.log(`  用量：prompt ${used.prompt_tokens ?? '-'} tokens / completion ${used.completion_tokens ?? '-'} tokens`);
  console.log('\n✅ 平台接入真实 LLM 已验证。启动 server（LLM_PROVIDER=doubao 或 kimi）即可用 Agent 生成页面。');
} catch (e) {
  console.error(`✗ 请求失败：${e.message}`);
  console.error('  请检查网络（火山方舟/Moonshot 端点可达性）或稍后重试。');
  process.exit(1);
}
