#!/usr/bin/env node
/**
 * 权限总闸自检（`pnpm perm:audit`）
 *
 * 为什么需要它：后台权限现在压在 auth.guard.ts 的一张 PERM_RULES 表上，
 * 表是手维护的，最大的风险是「新增了一个写接口但忘了加规则」——那等于静默放开。
 * 所以这里做两层检查：
 *
 *   A. 静态覆盖：扫 src 下所有 controller 的写方法，组合成 /api/... 路径，
 *      逐个看 PERM_RULES 是否命中。漏了就报错，CI/发版前跑。
 *   B. 在线矩阵：用真实账号打真实接口，逐格断言「该放行的不是 403，该拒的就是 403」。
 *
 * 用法：
 *   node scripts/perm-audit.mjs                 # A + B（需要服务在 :3000）
 *   node scripts/perm-audit.mjs --static        # 只跑 A，不需要服务
 *   BASE=http://localhost:3000 node scripts/perm-audit.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'apps/server/src');
const GUARD = join(SRC, 'modules/auth/auth.guard.ts');
const BASE = process.env.BASE ?? 'http://localhost:3000';
const STATIC_ONLY = process.argv.includes('--static');

let fails = 0;
const fail = (msg) => {
  fails += 1;
  console.log(`  ✗ ${msg}`);
};
const pad = (s, n) => String(s).padEnd(n, ' ');

// ---------------------------------------------------------------- A. 静态覆盖

/** 从 guard 源码里读出规则表：['POST', /^\/api\/admin\/x$/, 'perm'] */
function loadRules() {
  const src = readFileSync(GUARD, 'utf8');
  const body = src.slice(src.indexOf('const PERM_RULES'), src.indexOf('];', src.indexOf('const PERM_RULES')));
  const rules = [];
  const re = /\['(GET|POST|PATCH|DELETE|PUT)',\s*(\/\^.*?\/),\s*'([^']+)'\]/g;
  let m;
  while ((m = re.exec(body))) {
    // 规则表里的正则字面量（含 \/ 转义），用 Function 还原成真正的 RegExp
    rules.push({ method: m[1], test: new RegExp(new Function(`return ${m[2]}`)()), perm: m[3] });
  }
  return rules;
}

/** 扫 controller：@Controller('admin/hr') + @Post('employees') → ['POST','/api/admin/hr/employees'] */
function scanControllers(dir = SRC, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== 'node_modules') scanControllers(full, out);
      continue;
    }
    if (!name.endsWith('.controller.ts')) continue;
    const src = readFileSync(full, 'utf8');
    // 一个文件可能有多个 @Controller（mock-auth.controller.ts 就是），按出现顺序切段
    const ctrls = [...src.matchAll(/@Controller\(['"]([^'"]*)['"]\)/g)];
    if (!ctrls.length) continue;
    ctrls.forEach((c, i) => {
      const seg = src.slice(c.index, ctrls[i + 1]?.index ?? src.length);
      const scope = c[1].replace(/^\/|\/$/g, '');
      for (const [, method, sub] of seg.matchAll(/@(Get|Post|Patch|Delete|Put)\((?:\s*['"]([^'"]*)['"])?/g)) {
        const verb = method.toUpperCase();
        const suffix = (sub ?? '').replace(/^\/|\/$/g, '');
        const path = '/api/' + [scope, suffix].filter(Boolean).join('/');
        out.push({ verb, path, file: full.slice(SRC.length + 1) });
      }
    });
  }
  return out;
}

console.log('A. 静态覆盖检查（写接口是否都有权限规则）');
const rules = loadRules();
const routes = scanControllers();
console.log(`   规则 ${rules.length} 条 / 扫到路由 ${routes.length} 个`);

// 只需管后台域：其他域按角色收口，不在这张表里
const adminWrites = routes.filter((r) => r.path.startsWith('/api/admin/') && !['GET', 'HEAD'].includes(r.verb));
const uncovered = adminWrites.filter((r) => !rules.some((ru) => ru.method === r.verb && ru.test.test(r.path)));
const covered = adminWrites.length - uncovered.length;
console.log(`   后台写接口 ${adminWrites.length} 个，命中规则 ${covered} 个`);
if (uncovered.length) {
  for (const r of uncovered) fail(`未覆盖：${r.verb} ${r.path}  (${r.file})`);
} else {
  console.log('  ✓ 后台写接口全部命中规则，没有静默放开的写口');
}

// 规则自身要能对上真实路由，避免「正则写错永不命中」的幻觉
for (const ru of rules) {
  const hitAny = routes.some((r) => r.verb === ru.method && ru.test.test(r.path));
  if (!hitAny) fail(`规则空转：${ru.method} ${ru.test} → ${ru.perm} 没有任何真实路由命中`);
}

// 反查：每条规则的权限项必须是「已知权限项」，拼错的权限项等于永久 403
// 只取 SYSTEM_PERMS 这一段里的第一列，别被同文件其他字符串（菜单名、说明文字）串味
const permsSrc = readFileSync(join(SRC, 'modules/admin/domains.ts'), 'utf8');
const permsBlock = permsSrc.slice(permsSrc.indexOf('export const SYSTEM_PERMS'), permsSrc.indexOf('];', permsSrc.indexOf('export const SYSTEM_PERMS')));
const known = new Set([...permsBlock.matchAll(/\['([a-z]+:[a-z:]+)'/g)].map((m) => m[1]));
// 规则里的权限项支持 "a|b" 表示二者其一（两级审批就是这种），逐个校验
const badPerms = [...new Set(rules.flatMap((r) => String(r.perm).split('|').map((p) => p.trim())))]
  .filter((p) => p && !known.has(p));
if (badPerms.length) fail(`权限项不存在（拼写错？）：${badPerms.join(', ')}`);
else console.log(`  ✓ 规则引用的权限项全部在 SYSTEM_PERMS 里（${new Set(rules.map((r) => r.perm)).size} 项）`);

if (STATIC_ONLY) {
  console.log(fails ? `\n✗ 静态检查失败 ${fails} 项` : '\n✓ 静态检查通过');
  process.exit(fails ? 1 : 0);
}

// ---------------------------------------------------------------- B. 在线矩阵

async function login(account, password) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account, password }),
  });
  const json = await res.json().catch(() => ({}));
  const token = json?.data?.token;
  if (!token) throw new Error(`登录失败 ${account}: HTTP ${res.status} ${JSON.stringify(json).slice(0, 120)}`);
  return { token, role: json.data.user?.role, perms: json.data.user?.perms ?? [] };
}

const ACCOUNTS = {
  admin: ['admin', 'Admin@123'],
  hr: ['hr01', 'Hr@1234'],
  duty: ['duty01', 'Duty@123'],
  hse: ['hse01', 'Hse@123'],
  mgr: ['mgr01', 'Mgr@1234'],
};

/**
 * allow = 只要不是 401/403 就算通过（可能是 400 参数校验 / 404 资源不存在，说明权限已放行）
 * deny  = 必须是 403
 * skip  = 有副作用或无意义，不打
 */
const CASES = [
  // 读接口：HR 域自己人能用，别的业务角色进不来
  ['GET', '/api/admin/hr/employees', { hr: 'allow', duty: 'deny', admin: 'allow' }],
  ['GET', '/api/admin/hr/departments', { hr: 'allow', duty: 'deny', admin: 'allow' }],
  ['GET', '/api/admin/hr/meta', { hr: 'allow', hse: 'deny', admin: 'allow' }],
  // HR 日常 CRUD：空 body 打进去，靠 400 证明「权限通过、只是参数不对」，不落数据
  ['POST', '/api/admin/hr/employees', { hr: 'allow', duty: 'deny', admin: 'allow' }],
  ['PATCH', '/api/admin/hr/employees/emp-audit-nope', { hr: 'allow', duty: 'deny', admin: 'allow' }],
  ['DELETE', '/api/admin/hr/employees/emp-audit-nope', { hr: 'allow', duty: 'deny', admin: 'allow' }],
  ['POST', '/api/admin/hr/jobs', { hr: 'allow', duty: 'deny', admin: 'allow' }],
  ['POST', '/api/admin/hr/trainings', { hr: 'allow', duty: 'deny', admin: 'allow' }],
  // 高危运维口 + 系统域：HR 专员一律 403
  ['POST', '/api/admin/hr/plan-versions/import', { hr: 'deny', admin: 'allow' }],
  ['POST', '/api/admin/hr/plan-imports/batch-audit-nope/revert', { hr: 'deny', admin: 'allow' }],
  ['POST', '/api/admin/hr/snapshots/rebuild', { hr: 'deny', admin: 'skip' }],
  ['POST', '/api/admin/hr/employees/reveal-salary', { hr: 'deny', admin: 'allow' }],
  ['GET', '/api/admin/hr/employees/emp-audit-nope?revealSalary=1', { hr: 'deny', admin: 'allow' }],
  // §29 静态检查揪出来的 7 个未覆盖写口
  ['POST', '/api/admin/alarms/alarm-audit-nope/action', { hr: 'deny', admin: 'allow' }],
  ['PATCH', '/api/admin/video/cameras/cam-audit-nope/streams', { hr: 'deny', admin: 'allow' }],
  ['POST', '/api/admin/hr/plan-versions', { hr: 'deny', admin: 'allow' }],
  ['POST', '/api/admin/hr/plan-requests', { hr: 'allow', admin: 'allow' }],
  ['POST', '/api/admin/hr/plan-requests/PR-nope/approve', { hr: 'deny', admin: 'allow' }],
  ['POST', '/api/admin/hr/plan-requests/PR-nope/reject', { hr: 'deny', admin: 'allow' }],
  ['POST', '/api/admin/hr/plan-requests/PR-nope/cancel', { hr: 'allow', admin: 'allow' }],
  // 后台外壳：HR 要能拿到菜单，operator 不行
  ['GET', '/api/admin/bootstrap', { hr: 'allow', duty: 'deny', admin: 'allow' }],
  ['GET', '/api/admin/hr/plan-imports', { hr: 'allow', admin: 'allow' }],
  ['GET', '/api/admin/hr/plan-versions', { hr: 'allow', admin: 'allow' }],
  ['GET', '/api/admin/hr/plan-requests', { hr: 'allow', admin: 'allow' }],
  // 站点角色（operator）只该拿到"处置报警"这一条，后台一律进不来
  ['POST', '/api/v1/alarms/alarm-audit-nope/actions', { duty: 'allow', hse: 'allow', hr: 'deny', admin: 'allow' }],
  // 部门主管：能进后台，但只读、且只读本部门
  ['GET', '/api/admin/hr/employees', { mgr: 'allow', admin: 'allow' }],
  ['GET', '/api/admin/hr/departments', { mgr: 'allow', admin: 'allow' }],
  ['GET', '/api/admin/hr/meta', { mgr: 'allow', admin: 'allow' }],
  ['POST', '/api/admin/hr/employees', { mgr: 'deny', admin: 'allow' }],
  ['PATCH', '/api/admin/hr/employees/emp-audit-nope', { mgr: 'deny', admin: 'allow' }],
  // 部门主管现在有 hr:plan:submit：能为"本部门"提报（跨部门由 service 按 dataScope 拦，属业务 403 不是权限缺失）
  ['POST', '/api/admin/hr/plan-requests', { mgr: 'allow', admin: 'allow' }],
  ['GET', '/api/admin/audit', { hr: 'deny', mgr: 'deny', duty: 'deny', admin: 'allow' }],
  ['GET', '/api/admin/users', { hr: 'deny', admin: 'allow' }],
  ['POST', '/api/admin/users', { hr: 'deny', admin: 'allow' }],
  ['GET', '/api/admin/roles', { hr: 'deny', admin: 'allow' }],
  ['GET', '/api/admin/permissions', { hr: 'deny', admin: 'allow' }],
  ['GET', '/api/admin/dicts', { hr: 'deny', admin: 'allow' }],
  ['GET', '/api/admin/configs', { hr: 'deny', admin: 'allow' }],
  ['PATCH', '/api/admin/configs/cfg-audit-nope', { hr: 'deny', admin: 'allow' }],
];

console.log('\nB. 在线矩阵（真实账号 × 真实接口）');
const sessions = {};
for (const [role, [account, password]] of Object.entries(ACCOUNTS)) {
  try {
    sessions[role] = await login(account, password);
  } catch (e) {
    console.log(`  ! ${role} 账号不可用，跳过：${e.message}`);
  }
}
console.log(`   可用会话：${Object.keys(sessions).join(' / ') || '无'}  （${BASE}）`);

let cells = 0;
for (const [method, path, expect] of CASES) {
  const line = [];
  for (const [role, want] of Object.entries(expect)) {
    const s = sessions[role];
    if (!s) continue;
    if (want === 'skip') {
      line.push(`${role}=skip`);
      continue;
    }
    const res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.token}` },
      body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({}),
    });
    const body = await res.json().catch(() => ({}));
    // 注意：403 可能是"业务拒绝"（比如控制类动作要操作票，code 40301），
    // 只有守卫抛的才是权限拒绝——统一信封 code=403 或文案带"没有权限/无权访问"。
    const denied =
      res.status === 401 ||
      (res.status === 403 && (body?.code === 403 || /没有权限|无权访问/.test(String(body?.message ?? ''))));
    cells += 1;
    const ok = want === 'deny' ? denied : !denied;
    line.push(`${role}=${res.status}${ok ? '' : ` ✗期望${want === 'deny' ? 403 : '非403'}`}`);
    if (!ok) fail(`${method} ${path} [${role}] 期望 ${want}，实得 ${res.status}`);
  }
  console.log(`  ${pad(method, 6)} ${pad(path, 62)} ${line.join('  ')}`);
}

// ---------------------------------------------------------------- C. 行级数据范围

console.log('\nC. 行级数据范围（部门主管只看本部门）');
const mgrSession = sessions.mgr;
const adminSession = sessions.admin;
if (!mgrSession || !adminSession) {
  console.log('  ! 缺 mgr01 或 admin 会话，跳过');
} else {
  const mh = { Authorization: `Bearer ${mgrSession.token}` };
  const ah = { Authorization: `Bearer ${adminSession.token}` };
  const mine = await (await fetch(`${BASE}/api/admin/hr/employees?pageSize=200`, { headers: mh })).json();
  const rows = mine.rows ?? mine.items ?? [];
  const depts = [...new Set(rows.map((r) => r.deptName))];
  if (rows.length && depts.length === 1 && depts[0] === '研发中心') {
    console.log(`  ✓ 员工台账只返回本部门：${rows.length} 人，部门集合 [${depts.join(',')}]`);
  } else {
    fail(`员工台账越界：${rows.length} 行，部门集合 [${depts.join(',')}]`);
  }
  const hijack = await (await fetch(`${BASE}/api/admin/hr/employees?pageSize=200&deptId=d-fin`, { headers: mh })).json();
  const hijackRows = hijack.rows ?? hijack.items ?? [];
  const hijackDepts = [...new Set(hijackRows.map((r) => r.deptName))];
  if (hijackDepts.every((d) => d === '研发中心')) console.log('  ✓ 传别人部门 id 也不能越权（仍只返回本部门）');
  else fail(`查询参数放大范围：${hijackDepts.join(',')}`);

  const dep = await (await fetch(`${BASE}/api/admin/hr/departments`, { headers: mh })).json();
  if ((dep.rows ?? []).length === 1 && dep.rows[0].name === '研发中心') console.log('  ✓ 组织编制只返回 1 个部门（研发中心）');
  else fail(`组织编制越界：${(dep.rows ?? []).map((r) => r.name).join(',')}`);

  const all = await (await fetch(`${BASE}/api/admin/hr/employees?pageSize=200`, { headers: ah })).json();
  const allRows = all.rows ?? all.items ?? [];
  const otherDept = allRows.find((r) => r.deptName && r.deptName !== '研发中心');
  const own = rows[0];
  if (otherDept) {
    const r1 = await fetch(`${BASE}/api/admin/hr/employees/${otherDept.id}`, { headers: mh });
    if (r1.status === 404) console.log(`  ✓ 跨部门详情 404（${otherDept.deptName} ${otherDept.name}）`);
    else fail(`跨部门详情应 404，实得 ${r1.status}`);
  }
  if (own) {
    const r2 = await fetch(`${BASE}/api/admin/hr/employees/${own.id}`, { headers: mh });
    if (r2.status === 200) console.log(`  ✓ 本部门详情 200（${own.name}）`);
    else fail(`本部门详情应 200，实得 ${r2.status}`);
  }
  // meta 不写死数字：编制会随审批流变化，断言"和本部门那一行一致"才是真的口径一致
  const meta = await (await fetch(`${BASE}/api/admin/hr/meta`, { headers: mh })).json();
  const st = meta.stats ?? {};
  const row0 = (dep.rows ?? [])[0] ?? {};
  if (st.headcountPlan === row0.headcountPlan && st.onDuty === row0.onDuty) {
    console.log(`  ✓ meta 与部门行同口径：编制 ${st.headcountPlan} / 在岗 ${st.onDuty} / 达成 ${st.achievePct}%`);
  } else {
    fail(`meta 与本部门行不一致：meta ${st.headcountPlan}/${st.onDuty} vs 部门行 ${row0.headcountPlan}/${row0.onDuty}`);
  }
}

console.log(`\n${fails ? `✗ 失败 ${fails} 项` : `✓ 全部通过：静态 ${adminWrites.length} 个写口 + 在线 ${cells} 格`}`);
process.exit(fails ? 1 : 0);
