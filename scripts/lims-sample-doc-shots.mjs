import { launch, login, api } from './lims-cdp-lib.mjs';
import fs from 'node:fs';

// 验收截图：样品流转单据（第七块）。用法：CHROME_PATH=/usr/local/bin/chromium node scripts/lims-sample-doc-shots.mjs [输出目录]
const OUT = process.argv[2] || '/Users/MAc/Doubao/chats/2026-09-03/new-chat-2';
fs.mkdirSync(OUT, { recursive: true });
const W = 'http://localhost:5173/#/admin/lims/samples';
const admin = await login('admin', 'Admin@123');
const mgr = await login('lab03', 'Lab@1234');
const find = (scope, text) => `(() => { const el = [...document.querySelectorAll(${JSON.stringify(scope)} + ' button')].find(x => x.textContent.trim().includes(${JSON.stringify(text)})); if (!el) return 'NOT_FOUND'; el.click(); return 'ok'; })()`;
const type = (b, sel, value) => b.js(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)}); const t = el[el.length - 1]; if (!t) return 'NOT_FOUND'; t.value = ${JSON.stringify(value)}; t.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`);

// ── 演示数据：一单 5 个样品全部入库；1 个领用且已逾期（造超期提醒） ──
const ent = await api('POST', '/admin/lims/entrusts', { client: '北京京诚环保科技有限公司', bizType: 'sample', categoryId: 'cat-water', sampleCount: 5, itemIds: ['item-cod'], dueAt: '2027-01-15', amount: 6800, note: '样品流转演示' }, admin);
const rows = (await api('GET', '/admin/lims/samples?limit=300', undefined, admin)).rows.filter((r) => r.entrustId === ent.id);
for (const r of rows) await api('POST', `/admin/lims/samples/${r.id}/status`, { status: 'stored', location: 'A-0' + (rows.indexOf(r) + 1) }, admin);
await api('POST', '/admin/lims/samples/docs/outbound', { sampleIds: [rows[0].id], purpose: 'COD 复测前处理', holder: '张伟', dueBackAt: '2026-12-27 18:00' }, admin);
console.log('entrust', ent.no, 'samples', rows.length);

const A = await launch(9381, admin, 1600, 1000);
const M = await launch(9382, mgr, 1600, 1000);

console.log('step150'); // 样品台账——勾选列、批量按钮、逾期红字
await A.goto(W, 2500);
await A.js(`(() => { const cb = [...document.querySelectorAll('.sample-tbl tbody input[type=checkbox]')]; cb.slice(1, 3).forEach(c => { c.click(); }); return cb.length; })()`);
await A.shot(`${OUT}/验收-LIMS-150-样品台账勾选与批量领用归还销毁.png`);

console.log('step151'); // 流转单据面板 + 超期清单
await A.js(find('.filters', '流转单据'));
await new Promise((r) => setTimeout(r, 1200));
await A.js(find('.sfd-board', '查看超期清单'));
await new Promise((r) => setTimeout(r, 500));
await A.shot(`${OUT}/验收-LIMS-151-流转单据列表与超期未还提醒.png`);
await A.js(find('.filters', '流转单据'));
await new Promise((r) => setTimeout(r, 600));

console.log('step152'); // 领用出库弹窗（从台账勾选 2 个在库样品）
await new Promise((r) => setTimeout(r, 600));
await A.js(`(() => { const cb = [...document.querySelectorAll('.sample-tbl tbody input[type=checkbox]')].filter(c => !c.disabled); cb.slice(1, 3).forEach(c => { if (!c.checked) c.click(); }); return cb.length; })()`);
await A.js(find('.filters', '领用出库'));
await new Promise((r) => setTimeout(r, 500));
await A.shot(`${OUT}/验收-LIMS-152-领用出库弹窗.png`);
await A.js(find('.sfd-modal', '确认生效'));
await new Promise((r) => setTimeout(r, 1500));
await A.shot(`${OUT}/验收-LIMS-153-出库单生效后的单据详情.png`);

console.log('step154'); // 销毁申请弹窗（申请人 admin）
await A.js(`(() => { const el = document.querySelector('.sfd-detail .x'); if (el) el.click(); return 'ok'; })()`);
await new Promise((r) => setTimeout(r, 500));
await A.js(`(() => { const cb = [...document.querySelectorAll('.sample-tbl tbody input[type=checkbox]')].filter(c => !c.disabled); if (!cb[2]) return 'NO_CB_' + cb.length; cb[2].click(); return cb.length; })()`);
await A.js(find('.filters', '销毁申请'));
await new Promise((r) => setTimeout(r, 500));
await type(A, '.sfd-modal input[placeholder^="如：超过"]', '超过留样保存期（90 天）');
await A.shot(`${OUT}/验收-LIMS-154-销毁申请弹窗.png`);
await A.js(find('.sfd-modal', '提交销毁申请'));
await new Promise((r) => setTimeout(r, 1500));
// 提交后重新进入页面，从单据列表打开待审批单（申请人视角：只能撤回，不能自审）
const pendingNow = await api('GET', '/admin/lims/samples/docs?kind=dispose&status=pending', undefined, admin);
const myDoc = pendingNow.items[0];
await A.goto('about:blank', 200);
await A.goto(W, 2500);
await A.js(find('.filters', '流转单据'));
await new Promise((r) => setTimeout(r, 1200));
await A.js(`(() => { const tr = [...document.querySelectorAll('.sfd-tbl tbody tr')].find(t => t.textContent.includes(${JSON.stringify(myDoc?.no ?? 'zzz')})); if (!tr) return 'NO_ROW'; const b = [...tr.querySelectorAll('button')].find(x => x.textContent.includes('查看')); b.click(); return 'ok'; })()`);
await new Promise((r) => setTimeout(r, 1200));
await A.shot(`${OUT}/验收-LIMS-155-销毁待审批(申请人视角).png`);

console.log('step156'); // 主管视角——待审批列表与审批弹窗
const docs = await api('GET', '/admin/lims/samples/docs?kind=dispose&status=pending', null, mgr);
const pendingDoc = docs.items[0];
await M.goto(W, 2500);
await M.js(find('.filters', '流转单据'));
await new Promise((r) => setTimeout(r, 1200));
await M.js(find('.sfd-tbl', '审批'));
await new Promise((r) => setTimeout(r, 800));
await M.shot(`${OUT}/验收-LIMS-156-主管看待审批销毁单.png`);
await type(M, '.sfd-modal .sfd-field textarea', '留样期已满，同意销毁');
await M.shot(`${OUT}/验收-LIMS-157-主管审批销毁签名弹窗.png`);
await type(M, '.sfd-modal .sfd-field input[type=password]', 'Lab@1234');
await M.js(find('.sfd-modal', '批准并销毁'));
await new Promise((r) => setTimeout(r, 1500));
await M.shot(`${OUT}/验收-LIMS-158-销毁批准后签名链与时间线.png`);

console.log('step159'); // 样品台账——已销毁行与销毁方式
await A.goto('about:blank', 200);
await A.goto(W, 2500);
await A.shot(`${OUT}/验收-LIMS-159-样品台账已销毁与销毁审批中状态.png`);

console.log('step160'); // 作废弹窗（主管对生效的领用单作废）
await M.js(`(() => { const el = document.querySelector('.sfd-detail .x'); if (el) el.click(); return 'ok'; })()`);
await M.js(find('.sfd-filters', '已生效'));
await new Promise((r) => setTimeout(r, 800));
await M.js(`(() => { const b = [...document.querySelectorAll('.sfd-tbl tbody tr')].find(tr => tr.textContent.includes('领用出库')); const btn = b && [...b.querySelectorAll('button')].find(x => x.textContent.includes('查看')); if (!btn) return 'NOT_FOUND'; btn.click(); return 'ok'; })()`);
await new Promise((r) => setTimeout(r, 800));
await M.js(find('.sfd-detail', '作废单据'));
await new Promise((r) => setTimeout(r, 500));
await M.shot(`${OUT}/验收-LIMS-160-作废领用单弹窗.png`);

console.log('done', pendingDoc?.no);
process.exit(0);
