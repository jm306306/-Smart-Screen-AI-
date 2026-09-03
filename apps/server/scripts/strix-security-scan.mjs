#!/usr/bin/env node
/**
 * strix 发布前安全门禁脚本（CI 用）
 *
 * 流程：
 *   1. 检测 strix CLI；缺失则用 pipx 安装（strix-agent）；
 *   2. 运行 `strix --target <target>`（可选 STRIX_FLAGS 透传，如 -n 无头 / -m quick）；
 *   3. 解析 strix_runs 报告 + 控制台输出 → 分级汇总；
 *   4. 门禁：critical/high > 0 → 退出码 1（阻断发布），否则 0（放行）。
 *
 * 运行前置：Docker 运行中 + LLM Provider Key（STRIX_LLM / LLM_API_KEY）。
 *
 * 用法：
 *   STRIX_LLM="openai/gpt-5.4" LLM_API_KEY="..." \
 *     node scripts/strix-security-scan.mjs --target <url|repo|dir> --project proj-demo-a
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const args = process.argv.slice(2);
const targetIdx = args.indexOf('--target');
const projectIdx = args.indexOf('--project');
const target = targetIdx >= 0 ? args[targetIdx + 1] : process.env.STRIX_TARGET;
const projectId = projectIdx >= 0 ? args[projectIdx + 1] : process.env.STRIX_PROJECT ?? 'unknown';
const flags = (process.env.STRIX_FLAGS ?? '-n').split(/\s+/).filter(Boolean);

if (!target) {
  console.error('[strix-ci] 缺少 --target（目标 URL / 仓库 / 目录）');
  process.exit(2);
}

function ensureStrix() {
  const which = spawnSync('which', ['strix'], { encoding: 'utf8' });
  if (which.status === 0) return true;
  console.log('[strix-ci] strix CLI 未安装，尝试 pipx install strix-agent …');
  const pipx = spawnSync('pipx', ['install', 'strix-agent'], { encoding: 'utf8' });
  if (pipx.status !== 0) {
    console.error('[strix-ci] 安装失败（需 Docker + pipx）：\n' + (pipx.stderr || '').slice(0, 800));
    console.error('[strix-ci] 可手动安装：curl -sSL https://strix.ai/install | bash');
    return false;
  }
  return true;
}

function runStrix() {
  return new Promise((resolve) => {
    console.log(`[strix-ci] strix --target ${target} ${flags.join(' ')}`);
    const child = spawn('strix', ['--target', target, ...flags], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += String(d)));
    child.stderr.on('data', (d) => (out += String(d)));
    child.on('error', (e) => resolve({ ok: false, out, error: e.message }));
    child.on('close', (code) => resolve({ ok: code === 0, out, code }));
  });
}

function mapSeverity(s = '') {
  const v = String(s).toUpperCase();
  if (v.includes('CRITICAL')) return 'critical';
  if (v.includes('HIGH')) return 'high';
  if (v.includes('MEDIUM') || v.includes('MODERATE')) return 'medium';
  if (v.includes('LOW')) return 'low';
  return 'info';
}

async function collectFindings(out) {
  const findings = [];
  // 1) 控制台 Vulnerability Report 块
  const blocks = String(out).split(/(?=Vulnerability Report)/gi);
  for (const b of blocks) {
    if (!/severity/i.test(b)) continue;
    const get = (l) => (b.match(new RegExp(`${l}:\\s*([^\\n]+)`, 'i')) || [])[1]?.trim() ?? '';
    const title = get('Title') || '未命名漏洞';
    findings.push({
      title,
      severity: mapSeverity(get('Severity')),
      endpoint: get('Endpoint'),
      method: get('Method'),
      cvss: get('CVSS Vector'),
      description: (b.match(/Description:\s*([\s\S]*?)(?=\n[A-Z][a-zA-Z ]*:|$)/i) || [])[1]?.trim().slice(0, 300) ?? '',
    });
  }
  // 2) strix_runs 报告文件（JSON）
  if (existsSync('strix_runs')) {
    for (const run of await readdir('strix_runs', { withFileTypes: true }).catch(() => [])) {
      if (!run.isDirectory()) continue;
      for (const f of await readdir(join('strix_runs', run.name)).catch(() => [])) {
        if (!/\.(json|md)$/i.test(f)) continue;
        const raw = await readFile(join('strix_runs', run.name, f), 'utf-8').catch(() => '');
        if (!raw.trim()) continue;
        try {
          const data = JSON.parse(raw);
          const arr = Array.isArray(data) ? data : data.findings ?? data.results ?? [];
          for (const it of arr) {
            findings.push({
              title: String(it.title ?? it.name ?? '未命名漏洞'),
              severity: mapSeverity(it.severity ?? it.risk),
              endpoint: it.endpoint,
              method: it.method,
              cvss: it.cvss,
              description: String(it.description ?? ''),
            });
          }
        } catch {
          /* 非 JSON 忽略（控制台已解析 md） */
        }
      }
    }
  }
  return findings;
}

async function main() {
  if (!ensureStrix()) process.exit(2);
  const { ok, out } = await runStrix();
  const findings = await collectFindings(out);
  const summary = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) summary[f.severity]++;
  const blocking = summary.critical + summary.high;

  console.log(`\n[strix-ci] 项目: ${projectId} | 目标: ${target}`);
  console.log(`[strix-ci] 结果: critical=${summary.critical} high=${summary.high} medium=${summary.medium} low=${summary.low} info=${summary.info}（引擎=${ok ? 'strix' : 'strix(exit!=0)'}）`);
  for (const f of findings.slice(0, 20)) {
    console.log(`  - [${f.severity}] ${f.title}${f.endpoint ? ` @ ${f.method ?? 'GET'} ${f.endpoint}` : ''}`);
  }
  if (blocking > 0) {
    console.error(`\n[strix-ci] ❌ 发布阻断：存在 ${blocking} 个高危以上漏洞，请修复后复扫（修复路径见报告）`);
    process.exit(1);
  }
  console.log('\n[strix-ci] ✅ 安全门禁通过，可发布');
  process.exit(0);
}

main().catch((e) => {
  console.error('[strix-ci] 执行异常：', e.message);
  process.exit(2);
});
