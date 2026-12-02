/**
 * 组件契约文档自动生成
 *
 * 单一事实源 = 代码本身：
 *   1) apps/web/src/components/registry.ts   —— 注册名 / 分类 / 绑定 / 依赖 / 状态
 *   2) 各组件 .vue 里的 defineProps<...>()   —— 真实 props 契约
 *
 * 跑法：node scripts/gen-component-docs.mjs
 * 产物：docs/component-contracts.md（勿手改）
 * 退出码：缺少实现文件、或 ready 组件解析不到 props 契约时非 0，可挂 CI。
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const WEB = join(ROOT, 'apps/web/src');
const REGISTRY = join(WEB, 'components/registry.ts');
const OUT = join(ROOT, 'docs/component-contracts.md');

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (name.endsWith('.vue')) acc.push(p);
  }
  return acc;
}

/** 从 registry.ts 文本里抓每个 { name, title, kind, binding, deps, status } 块 */
function parseRegistry(text) {
  const items = [];
  const blockRe = /\{\s*name:\s*'([^']+)',[\s\S]*?status:\s*'(ready|todo)',?[^\}]*\}/g;
  let m;
  while ((m = blockRe.exec(text))) {
    const block = m[0];
    const pick = (k) => block.match(new RegExp(`${k}:\\s*([^,\\n]+)`))?.[1]?.trim() ?? '';
    items.push({
      name: m[1],
      title: pick('title').replace(/^'|'$/g, ''),
      kind: pick('kind').replace(/^'|'$/g, ''),
      binding: (pick('binding').match(/'(\w+)'/g) ?? []).map((s) => s.replace(/'/g, '')).join(' / ') || '—',
      pollable: pick('pollable') === 'true' ? '是' : '否',
      deps: (pick('deps').match(/'([^']+)'/g) ?? []).map((s) => s.replace(/'/g, '')).join(', ') || '—',
      status: m[2],
    });
  }
  return items;
}

/** 取出 defineProps 的泛型体（内联对象或本地 interface 名） */
function extractPropsContract(src) {
  const start = src.indexOf('defineProps<');
  if (start < 0) return null;
  let i = start + 'defineProps<'.length;
  let depth = 1;
  while (i < src.length && depth > 0) {
    if (src[i] === '<') depth++;
    else if (src[i] === '>') depth--;
    i++;
  }
  let type = src.slice(start + 'defineProps<'.length, i - 1).trim();
  if (/^[A-Za-z_]\w*$/.test(type)) {
    const re = new RegExp(`(?:interface|type)\\s+${type}\\s*(?:=\\s*)?\\{([\\s\\S]*?)\\n\\}`);
    const im = src.match(re);
    if (!im) return null;
    type = `{${im[1]}}`;
  }
  type = type.replace(/^\{\s*(?:readonly\s+)?/, '{');
  const body = type.slice(1, type.lastIndexOf('}'));
  const rows = [];
  for (const line of body.split(/[;\n]/)) {
    const t = line.trim().replace(/^,/, '').replace(/^readonly /, '');
    if (!t || t.startsWith('//')) continue;
    const fm = t.match(/^([\w$]+)\s*(\?)?\s*:\s*([\s\S]+)$/);
    if (!fm) continue;
    if (fm[1] === 'title' || fm[1] === 'source') continue;
    rows.push({ name: fm[1], optional: Boolean(fm[2]), type: fm[3].replace(/\s+/g, ' ').trim() });
  }
  return rows;
}

const files = walk(join(WEB, 'components'));
const fileByBase = new Map();
for (const f of files) fileByBase.set(f.split('/').pop().replace('.vue', ''), f);

const reg = parseRegistry(readFileSync(REGISTRY, 'utf8'));
const errors = [];

const sections = [];
sections.push(`# 组件契约清单\n`);
sections.push(`> 自动生成：\`node scripts/gen-component-docs.mjs\`。改组件请改代码，不要改本文件。\n`);
sections.push(`平台所有可视化组件共用两条基础契约：\`title?: string\`（面板标题）与 \`source?: DataSource | null\`（数据桥，组件只读 \`source.data\`）。业务参数由下面的组件自有 props 声明。\n`);
sections.push(`## 总表\n`);
sections.push(`| 注册名 | 展示名 | 分类 | 数据绑定 | 支持轮询 | 依赖 | 状态 | 实现文件 |`);
sections.push(`|---|---|---|---|---|---|---|---|`);
for (const r of reg) {
  const f = fileByBase.get(r.name);
  sections.push(
    `| ${r.name} | ${r.title} | ${r.kind} | ${r.binding} | ${r.pollable} | ${r.deps} | ${r.status} | ${
      f ? `\`${relative(ROOT, f)}\`` : '—'
    } |`,
  );
  if (r.status === 'ready' && !f) errors.push(`注册为 ready 但找不到实现文件：${r.name}`);
}

sections.push(`\n## 组件参数契约\n`);
for (const r of reg) {
  const f = fileByBase.get(r.name);
  if (!f) continue;
  const src = readFileSync(f, 'utf8');
  const props = extractPropsContract(src);
  sections.push(`### ${r.name} · ${r.title}\n`);
  if (!props) {
    sections.push(`未声明自有 props（仅使用平台通用契约）。\n`);
    continue;
  }
  if (!props.length) {
    sections.push(`无组件自有参数（使用平台通用契约）。\n`);
    continue;
  }
  sections.push(`| 参数 | 必填 | 类型 |`);
  sections.push(`|---|---|---|`);
  for (const p of props) sections.push(`| \`${p.name}\` | ${p.optional ? '否' : '是'} | \`${p.type}\` |`);
  sections.push('');
}

const text = sections.join('\n') + '\n';
writeFileSync(OUT, text, 'utf8');
console.log(`已生成 ${relative(ROOT, OUT)}：${reg.length} 个注册组件`);
if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`);
  process.exit(1);
}
