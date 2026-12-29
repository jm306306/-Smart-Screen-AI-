import { launch, login, api } from './lims-cdp-lib.mjs';

const OUT = '/Users/MAc/Doubao/chats/2026-09-03/new-chat-2';
const W = 'http://localhost:5173/#/admin/lims/entrusts';
const admin = await login('admin', 'Admin@123');
const mgr = await login('lab03', 'Lab@1234');
const click = (b, text) => b.js(`(() => { const el = [...document.querySelectorAll('button')].find(x => x.textContent.trim().includes(${JSON.stringify(text)})); if (!el) return 'NOT_FOUND'; el.click(); return 'ok'; })()`);
const clickIn = (b, scope, text) => b.js(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(scope)} + ' button')].find(x => x.textContent.trim().includes(${JSON.stringify(text)})); if (!el) return 'NOT_FOUND'; el.click(); return 'ok'; })()`);
const type = (b, sel, value) => b.js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'NOT_FOUND'; el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); return 'ok'; })()`);
const reviewUrl = (id) => `${W}?entrust=${id}&tab=review`;

// ── 准备演示数据：一张真实客户的新委托（待评审） ──
const created = await api('POST', '/admin/lims/entrusts', {
  client: '北京京诚环保科技有限公司', bizType: 'sampling', categoryId: 'cat-air', sampleCount: 2,
  itemIds: ['item-benzene', 'item-toluene', 'item-pm10'], dueAt: '2027-01-15', note: '厂界无组织排放季度监测（评审演示）',
}, admin);
const id = created.id; console.log('entrust', id, created.no);

const A = await launch(9381, admin, 1600, 1000);
const M = await launch(9382, mgr, 1600, 1000);

// 141：左侧菜单重排 + 列表"待评审"徽标
await A.goto(`${W}`, 2200);
await A.shot(`${OUT}/验收-LIMS-141-菜单一级二级重排与待评审徽标.png`);
console.log('menu groups:', await A.js(`[...document.querySelectorAll('aside .group-title, aside h4, aside .group > header, aside [class*=group]')].map(e => e.textContent.trim()).filter(Boolean).slice(0, 12)`));

// 142：评审页签（待提交评审）
await A.goto(reviewUrl(id), 2200);
await A.shot(`${OUT}/验收-LIMS-142-委托评审页签待提交.png`);
console.log('142 submit:', await click(A, '提交评审'));
await A.wait(500);
await type(A, '.erv-modal input', '客户资料齐全，报价已确认');
await A.wait(300);
console.log('142 confirm:', await clickIn(A, '.erv-modal', '提交评审'));  // 弹窗里的"提交评审"按钮
await A.wait(1500);
await A.shot(`${OUT}/验收-LIMS-143-提交后评审中状态.png`);

// 143：主管侧评审结论（驳回）弹窗
await M.goto(reviewUrl(id), 2200);
console.log('143 open:', await click(M, '评审结论'));
await M.wait(500);
await M.wait(300); await type(M, '.erv-modal textarea', '采样点位与厂界距离不明确，请补充点位示意后再提交');
await type(M, '.erv-modal input[type=password]', 'Lab@1234');
await M.wait(300);
await M.shot(`${OUT}/验收-LIMS-144-主管评审结论签名弹窗.png`);
console.log('143 reject:', await click(M, '驳回'));
await M.wait(1500);
await M.shot(`${OUT}/验收-LIMS-145-驳回后退回待提交.png`);

// 再提交 → 主管通过（走接口，截图聚焦变更流程）
await api('POST', `/admin/lims/entrusts/${id}/review/submit`, { note: '已补充点位示意' }, admin);
await api('POST', `/admin/lims/entrusts/${id}/review/decide`, { verdict: 'approve', password: 'Lab@1234', opinion: '同意受理' }, mgr);

// 145：变更申请弹窗（改金额）
await A.goto('about:blank', 200); await A.goto(reviewUrl(id), 2400);
console.log('145 open change:', await click(A, '发起变更申请'));
await A.wait(500);
await A.wait(400); await type(A, '.erv-grid input[type=number]', '26000');
await type(A, '.erv-modal > .erv-field input', '客户追加两个检测点位，费用相应调整');
await A.wait(300);
await A.shot(`${OUT}/验收-LIMS-146-变更申请弹窗与差异预览.png`);
console.log('145 submit:', await click(A, '提交变更申请'));
await A.wait(1500);
await A.shot(`${OUT}/验收-LIMS-147-变更待审批卡片(申请人视角).png`);

// 146：主管审批变更
await M.goto('about:blank', 200); await M.goto(reviewUrl(id), 2400);
await M.shot(`${OUT}/验收-LIMS-148-变更待审批卡片(审批人视角).png`);
console.log('146 approve open:', await clickIn(M, '.erv-pending', '审批'));
await M.wait(500);
await type(M, '.erv-modal textarea', '按补充点位调整费用，同意');
await type(M, '.erv-modal input[type=password]', 'Lab@1234');
await M.wait(300);
console.log('146 approve:', await click(M, '批准并生效'));
await M.wait(1500);
await M.shot(`${OUT}/验收-LIMS-149-变更批准生效后的时间线.png`);

// 证据：最终状态
const fin = await api('GET', `/admin/lims/entrusts/${id}/review`, undefined, admin);
console.log('final', JSON.stringify({ reviewStatus: fin.reviewStatus, changeStatus: fin.changeStatus, timeline: fin.timeline.map((t) => [t.kind, t.round, t.verdict, t.signerName]) }));
await A.close(); await M.close();
console.log('DONE');
