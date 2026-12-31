#!/usr/bin/env node
/**
 * LIMS 端到端回归脚本（一线交付前的自检）
 *
 * 为什么要有它：这个域有 20 多个状态、十几张表、四眼原则、质控门禁、签名链哈希。
 * 每次改代码靠"点页面看看"是撑不住的，必须有一条能重复跑的链路证明：
 *
 *   委托 → 现场采样 → 扫码接样 → 录结果（换算/修约/检出限）→ 质控（超差→复测）
 *        → 三级签名（四眼）→ 出报告（质控/批准双门禁）→ 三级签发 → 附件哈希
 *        → 公开验真 → 作废 → 出修订版 → 审计链验签 → 仪器导入闭环
 *
 * 用法：
 *   node scripts/e2e-lims.mjs                     # 默认打 http://localhost:3000/api
 *   SSAI_BASE=https://lims.example.com/api node scripts/e2e-lims.mjs
 *
 * 退出码 0 = 全绿；非 0 = 有断言失败（会打印失败清单）。
 * 每次运行都会新建一张委托单和一份报告，数据留在 .data/app.db 里，不删——留痕比干净重要。
 */
const BASE = (process.env.SSAI_BASE || 'http://localhost:3000/api').replace(/\/+$/, '');
const PAIRS = [
  { account: 'admin', password: 'Admin@123', name: '系统管理员' },
  { account: 'lab01', password: 'Lab@1234', name: '李静' },
  { account: 'lab03', password: 'Lab@1234', name: '王建国' },
];
const results = [];
let seq = 0;

function ok(step, detail = '') {
  results.push({ ok: true, step, detail });
  console.log(`  ✅ ${step}${detail ? ` — ${detail}` : ''}`);
}
function bad(step, detail = '') {
  results.push({ ok: false, step, detail });
  console.log(`  ❌ ${step}${detail ? ` — ${detail}` : ''}`);
}
function check(step, cond, detail = '') {
  if (cond) ok(step, detail); else bad(step, detail);
  return cond;
}
function head(title) { console.log(`\n[${'='.repeat(6)}] ${title}`); }

async function call(method, path, { token, body, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${path}`, {
    method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await res.text();
  let rawData = text;
  try { rawData = JSON.parse(text); } catch { /* 非 JSON 原样返回 */ }
  // 后台接口统一包成 { code, data, message }；上传/公开接口是裸对象。
  // 这里统一拆一层，断言才写得起：调用方只看业务数据。
  const data = rawData && typeof rawData === 'object' && 'code' in rawData && 'data' in rawData ? rawData.data : rawData;
  return { status: res.status, data, raw: rawData };
}
const get = (p, t) => call('GET', p, { token: t });
const post = (p, b, t) => call('POST', p, { token: t, body: b });
const patch = (p, b, t) => call('PATCH', p, { token: t, body: b });

async function login(p) {
  const r = await post('/auth/login', { account: p.account, password: p.password });
  if (r.status >= 300 || !r.data?.token) throw new Error(`登录失败 ${p.account}: ${JSON.stringify(r.data)}`);
  return { ...p, token: r.data.token, id: r.data.user?.id ?? r.data.user?.account };
}

function msg(r) {
  const m = r.raw?.message ?? r.data?.message;
  return Array.isArray(m) ? m.join('; ') : String(m ?? JSON.stringify(r.data)).slice(0, 160);
}

async function main() {
  console.log(`LIMS E2E → ${BASE}`);
  const [admin, lab1, lab3] = await Promise.all(PAIRS.map(login));
  ok('登录（admin / lab01 / lab03）');

  // ── 0. 元数据 ────────────────────────────────────────────────
  head('0. 元数据与静态数据');
  const meta = await get('/admin/lims/meta', lab1.token);
  const metaData = meta.data?.data ?? meta.data;
  const cats = metaData.categories ?? [];
  const items = metaData.items ?? [];
  const water = cats.find((c) => c.code === 'WATER') ?? cats.find((c) => c.name?.includes('废水'));
  const cod = items.find((i) => i.code === 'COD');
  const nh3 = items.find((i) => i.code === 'NH3N');
  check('类别/项目字典可取', Boolean(water && cod && nh3), `类别 ${water?.name} · 项目 ${cod?.name}/${nh3?.name}`);

  // ── 1. 委托 + 现场采样 ─────────────────────────────────────
  head('1. 建委托单（现场采样，2 样品 × 2 项目）');
  const ent = await post('/admin/lims/entrusts', {
    client: `E2E 自检客户 ${new Date().toISOString().slice(11, 19)}`,
    bizType: 'sampling', categoryId: water.id, itemIds: [cod.id, nh3.id],
    sampleCount: 2, skipReview:true, note: 'e2e 脚本自动创建，请勿手工修改',
  }, admin.token);
  const entId = ent.data?.id;
  check('委托单创建', ent.status < 300 && Boolean(entId), `${ent.data?.no} · ${ent.data?.taskCount} 条任务`);

  const detail = await get(`/admin/lims/entrusts/${entId}`, admin.token);
  const samples = (detail.data?.samples ?? []).map((s) => ({ ...s }));
  const tasks = (detail.data?.tasks ?? []).map((t) => ({ ...t }));
  check('委托下样品与任务落地', samples.length === 2 && tasks.length === 4,
    `样品 ${samples.map((s) => s.code).join(',')} · 任务 ${tasks.length}`);
  check('现场样品建单不代填采样人和时间', samples.every((s) => s.status === 'sampled' && !s.collectedBy && !s.collectedAt),
    samples.map((s) => s.status).join('/'));

  // 第二张单（给错密码断言与仪器导入用），建完先不接样
  const ent2 = await post('/admin/lims/entrusts', {
    client: `E2E 仪器导入客户 ${new Date().toISOString().slice(11, 19)}`,
    bizType: 'sample', categoryId: water.id, itemIds: [cod.id, nh3.id], sampleCount: 1,
  }, admin.token);
  const d2 = await get(`/admin/lims/entrusts/${ent2.data?.id}`, admin.token);
  const s2s = d2.data?.samples?.[0];
  const ent2TaskId = d2.data?.tasks?.[0]?.id;
  const sampleUrl = '/admin/lims/samples/'+samples[0].id;
  check('新单不能跳过评审',ent.data.reviewStatus==='pending');
  check('未评审不能派工',/评审/.test(msg(await post('/admin/lims/field-jobs',{entrustId:entId,assignee:'lab03'},admin.token))));
  check('未评审不能采样',/评审/.test(msg(await post(sampleUrl+'/collect',{},lab3.token))));
  check('未评审不能接样',/评审/.test(msg(await post(sampleUrl+'/receive',{},lab3.token))));
  check('未评审送样单不得录入',/评审/.test(msg(await patch('/admin/lims/tasks/'+ent2TaskId+'/result',{result:'40'},lab1.token))));
  for(const id of [entId,ent2.data.id]){
    const path='/admin/lims/entrusts/'+id+'/review/';
    await post(path+'submit',{},admin.token);
    const approved=await post(path+'decide',{verdict:'approve',password:lab3.password,opinion:'验收测试'},lab3.token);
    check('独立评审通过',approved.data?.reviewStatus==='approved',msg(approved));
  }
  const job=await post('/admin/lims/field-jobs',{entrustId:entId,assignee:'lab03'},admin.token);
  check('通过评审后派工',job.data?.status==='dispatched',msg(job));
  const jobPath='/admin/lims/field-jobs/'+job.data?.id;
  check('其他人不能代接单',(await post(jobPath+'/accept',{},admin.token)).status===403);
  check('无效接单坐标被拒',(await post(jobPath+'/accept',{lat:120,lng:31},lab3.token)).status===400);
  check('指定人员接单',(await post(jobPath+'/accept',{},lab3.token)).data?.status==='accepted');
  check('未采样不能接样',/采样/.test(msg(await post(sampleUrl+'/receive',{},lab3.token))));
  check('拒绝异常定位',(await post(sampleUrl+'/collect',{lat:94,lng:30},lab3.token)).status===400);
  check('拒绝未来采样',(await post(sampleUrl+'/collect',{takenAt:'2099-12-01 00:00:00'},lab3.token)).status===400);
  const isolated=process.env.LIMS_TEST_FIXTURES==='1' && new URL(BASE).hostname==='127.0.0.1';
  const bind=(id,equipmentId,previous)=>post('/admin/lims/tasks/'+id+'/instrument',{equipmentId,previous},lab3.token);
  const codTask=tasks.find(t=>t.sampleId===samples[0].id && t.itemCode==='COD');
  let returnVersion, asset, testBatch, testUse, cert;
  if(isolated){
    const create=async (path,data)=>(await post('/admin/lims/'+path,data,admin.token)).data.id;
    asset=await create('resources/equipment',{name:'追溯仪器',code:'TRACE-'+Date.now(),calibrateDue:'2020-01-01'});
    check('过期仪器不可绑定',(await bind(codTask.id,asset)).status===400);
    await patch('/admin/lims/resources/equipment/'+asset,{calibrateDue:'2099-01-01'},admin.token);
    check('在用仪器选项',(await get('/admin/lims/task-instruments',lab3.token)).data.some(x=>x.id===asset));
    for(const t of [...d2.data.tasks,codTask]) check('绑定仪器',(await bind(t.id,asset)).data.id===asset);
    cert=(await get('/admin/lims/resources/certs',admin.token)).data.rows.find(r=>r.account==='lab01');
    await patch('/admin/lims/resources/certs/'+cert.id,{status:'过期'},admin.token);
    check('资质过期待办',(await get('/admin/lims/inbox',admin.token)).data.rows.some(r=>r.kind==='certificate' && r.refId===cert.id));
    check('过期人员禁止录入',(await patch('/admin/lims/tasks/'+ent2TaskId+'/result',{result:'42'},lab1.token)).status===403);
    await patch('/admin/lims/resources/certs/'+cert.id,{status:'有效'},admin.token);
    const supplierId=await create('resources/suppliers',{name:'追溯供应商',supplierType:'物料供应商'});
    const material=await create('reagents',{name:'追溯耗材',kind:'consumable',unit:'瓶'});
    testBatch=await create('reagents/'+material+'/batches',{qtyIn:5,unitPrice:'12.30',batchNo:'TRACE-001',supplierId,expireAt:'2099-01-01'});
    const issue=qty=>post('/admin/lims/reagents/batches/'+testBatch+'/consume',{taskId:codTask.id,qty,purpose:'追溯回归'},admin.token);
    check('任务领用超量拦截',(await issue(6)).status===400);
    testUse=(await issue(2)).data.id;
    check('领用绑定检测任务',!!testUse);
    const returned=await post('/admin/lims/operations/returns/'+testUse,{action:'return',qty:0.5,note:'退回余量',version:''},admin.token);
    check('登记实际退库量',returned.status<300,msg(returned));
    returnVersion=returned.data.id;
  } else {
    const available=(await get('/admin/lims/task-instruments',lab3.token)).data;
    if(!available?.length) throw Error('仪器导入测试需要一台校准、核查有效的在用仪器');
    for(const t of d2.data.tasks) await bind(t.id,available[0].id);
  }
  await patch(`/admin/lims/tasks/${ent2TaskId}/result`, { result: '40', unit: 'mg/L' }, lab1.token);

  // ── 2. 接样门禁 ────────────────────────────────────────────
  head('2. 未接样不许录结果（门禁）');
  const blocked = await patch(`/admin/lims/tasks/${tasks[0].id}/result`, { result: '1.0' }, lab3.token);
  check('未接样录结果被拒（400）', blocked.status === 400 && /接样/.test(msg(blocked)), msg(blocked));

  // ── 3. 扫码 + 接样 ─────────────────────────────────────────
  head('3. 扫码接样');
  const scan = await post('/admin/lims/scan', { code: samples[0].code.toLowerCase() }, lab3.token);
  check('扫码命中样品（大小写不敏感）', scan.data?.kind === 'sample', `kind=${scan.data?.kind}`);
  for (const s of samples) {
    const path='/admin/lims/samples/'+s.id;
    const collected=await post(path+'/collect',{note:'现场记录',addr:'一号点位'},lab3.token);
    check('现场登记成功',!!collected.data?.collectedAt,msg(collected));
    check('采样记录不可覆盖',(await post(path+'/collect',{},lab3.token)).status===409);
    if(s.id===samples.at(-1).id) {
      const finished=await post(jobPath+'/done',{note:'现场采集完成'},lab3.token);
      check('现场报完工不自动接样',finished.data?.status==='done' && finished.data?.pendingReceive===1,msg(finished));
    }
    const rec = await post(`/admin/lims/samples/${s.id}/receive`, {note:'接样记录',
      lat: 39.9042, lng: 116.4074, addr: '北京市朝阳区北苑路 甲 1 号（实验室接样台）',
    }, lab3.token);
    check('采样与接样备注分别保留',rec.data?.fieldNote==='现场记录' && rec.data?.receiveNote==='接样记录');
    check('禁止重复接样',(await post(path+'/receive',{},lab3.token)).status===400);
    if (rec.status >= 300) bad(`接样 ${s.code}`, msg(rec)); else ok(`接样 ${s.code}`, `status=${rec.data?.status ?? 'received'}`);
  }

  // ── 4. 录结果：换算 / 修约 / 未检出 ────────────────────────
  head('4. 结果录入（单位换算 + 修约 + 检出限）');
  if(isolated) {
    const write=()=>patch('/admin/lims/tasks/'+codTask.id+'/result',{result:'30'},lab3.token);
    await patch('/admin/lims/resources/equipment/'+asset,{verifyDue:'2020-06-01'},admin.token);
    check('绑定后核查失效拦截',/仪器/.test(msg(await write())));
    await patch('/admin/lims/resources/equipment/'+asset,{verifyDue:'2099-01-01'},admin.token);
    check('隔离已领用批次',(await patch('/admin/lims/reagents/batches/'+testBatch,{status:'quarantine',note:'回归检查'},admin.token)).status===200);
    check('领用后隔离拦截',/批次/.test(msg(await write())));
    await patch('/admin/lims/reagents/batches/'+testBatch,{status:'in_stock'},admin.token);
  }
  const plan = [
    { sample: 0, item: 'COD', value: '46500', unit: 'μg/L', expect: '46.5', why: 'μg/L → mg/L' },
    { sample: 0, item: 'NH3N', value: '0.31', unit: 'mg/L', expect: '＜0.50（未检出）', why: '低于 LOD 0.5' },
    { sample: 1, item: 'COD', value: '88', unit: 'mg/L', expect: '88.0', why: '限值 100，合格' },
    { sample: 1, item: 'NH3N', value: '16.4', unit: 'mg/L', expect: '16.40', why: '限值 15，超标' },
  ];
  const entered = {};
  for (const p of plan) {
    const task = tasks.find((t) => t.sampleId === samples[p.sample].id && t.itemCode === p.item);
    const r = await patch(`/admin/lims/tasks/${task.id}/result`, { result: p.value, unit: p.unit }, lab3.token);
    const stored = r.data?.result;
    check(`${samples[p.sample].code}/${p.item} ${p.value}${p.unit} → ${stored}`,
      stored === p.expect, `期望 ${p.expect}，实际 ${stored}${r.data?.judge ? `，判定 ${r.data.judge}` : ''}`);
    entered[`${p.sample}-${p.item}`] = { taskId: task.id, stored, judge: r.data?.judge };
  }
  if(isolated) {
    const snapshot=(await get('/admin/lims/tasks?taskId='+codTask.id,admin.token)).data.rows[0].resources;
    check('人员及仪器留痕',snapshot?.person.account==='lab03' && snapshot.equipment.id===asset);
    check('扣除退库后成本 18.45 元',snapshot?.costFen===1845 && snapshot.materials[0].qty===1.5);
    const frozen=await post('/admin/lims/operations/returns/'+testUse,{action:'return',version:returnVersion,qty:1,note:'退库检查'},admin.token);
    check('结果冻结后不能退库',frozen.status===409 && msg(frozen).includes('冻结'),msg(frozen));
    check('录入后禁止更换仪器',(await bind(codTask.id,asset,asset)).status===409);
    await patch('/admin/lims/resources/certs/'+cert.id,{status:'停用'},admin.token);
    const denied=await post('/admin/lims/tasks/'+codTask.id+'/sign',{step:'cross',password:lab1.password},lab1.token);
    check('停用证书禁止签名',denied.status===403 && /资质/.test(msg(denied)));
    await patch('/admin/lims/resources/certs/'+cert.id,{status:'有效'},admin.token);
  }
  check('超标项判定为 fail', entered['1-NH3N']?.judge === 'fail', `judge=${entered['1-NH3N']?.judge}`);
  check('未检出项按上限型限值判合格', entered['0-NH3N']?.judge === 'pass', `judge=${entered['0-NH3N']?.judge}`);

  // ── 5. 质控：超差 → 拦截出报告 → 复测通过 ─────────────────
  head('5. 质控规则与出报告门禁（先超差、再复测）');
  const qcTask = tasks.find((t) => t.sampleId === samples[0].id && t.itemCode === 'COD');
  // 切换项目启用曲线只允许在回归脚本创建的本地独立库中执行。
  let usedCurve;
  if (process.env.LIMS_TEST_FIXTURES === '1' && new URL(BASE).hostname === '127.0.0.1') {
    const root = '/admin/lims/curves';
    const points = [0,50,100].map(x=>({x,y:x*2+1}));
    const create = async (extra={}) => (await post(root,{itemId:cod.id,points,...extra},lab3.token)).data;
    const review = (row,step,token=admin.token) => post(root+'/'+row.id+'/'+step,{version:row.version,note:'回归审核'},token);
    const submit = row=>review(row,'submit',lab3.token);
    const expired = await create({expiresAt:'2000-01-01'});
    check('过期草稿无法提交',(await submit(expired)).status===400);
    const weak = await create({points:[{x:0,y:0},{x:1,y:4},{x:2,y:3}]});
    check('低相关系数拒绝提交',(await submit(weak)).status===400);
    const draft = await create();
    check('草稿不可直接启用',(await review(draft,'activate')).status===409);
    const pending = (await submit(draft)).data;
    check('提交审核冻结草稿',pending.status==='pending' && (await patch(root+'/'+draft.id,{name:'不应写入'},lab3.token)).status===409);
    const inBox = async token=>(await get('/admin/lims/inbox',token)).data.rows.some(r=>r.kind==='curve' && r.refId===draft.id);
    check('审核待办排除本人',(await inBox(admin.token)) && !(await inBox(lab3.token)));
    check('本人不能审批',(await review(pending,'activate',lab3.token)).status===403);
    check('检测员不能审批',(await review(pending,'activate',lab1.token)).status===403);
    const rejected = (await review(pending,'reject')).data;
    check('驳回保留意见',rejected.status==='draft' && rejected.reviewNote==='回归审核');
    const edit = await patch(root+'/'+draft.id,{name:'修改后',version:rejected.version},lab3.token);
    check('驳回后可修改',edit.data.name==='修改后',msg(edit));
    const current = (await submit(edit.data)).data;
    check('拒绝旧版本审批',(await review(pending,'activate')).status===409);
    usedCurve = (await review(current,'activate')).data;
    check('独立审核并启用',usedCurve.status==='active' && usedCurve.reviewedBy==='admin' && !(await inBox(admin.token)));
    const url = '/admin/lims/tasks/'+qcTask.id+'/result';
    const input = {curveId:draft.id,response:94,result:'999'};
    const other = tasks.find(t=>t.itemCode==='NH3N');
    check('不同项目不能混用曲线',(await patch('/admin/lims/tasks/'+other.id+'/result',input,lab3.token)).status===400);
    check('质控引用校验项目',(await post('/admin/lims/qc',{taskId:other.id,kind:'curve',data:{curveId:draft.id}},lab3.token)).status===400);
    check('超范围禁止写入',(await patch(url,{...input,response:222},lab3.token)).status===400);
    const saved = await patch(url,input,lab3.token);
    check('服务端依原始响应重算并保存来源',saved.data.result==='46.5' && saved.data.curveSource?.response===94,msg(saved));
    const replacement = (await submit(await create())).data;
    const next = await review(replacement,'activate');
    check('新曲线启用后旧曲线自动停用',next.data.status==='active' && (await get(root+'/'+draft.id,lab3.token)).data.status==='retired');
    check('旧曲线不可再用于检测',(await patch(url,input,lab3.token)).status===400);
    check('旧曲线禁止修改',(await patch(root+'/'+draft.id,{name:'不可修改'},lab3.token)).status===409);
    const rows = (await get('/admin/lims/tasks?entrustId='+entId,lab3.token)).data.rows;
    check('历史任务保留原曲线',rows.find(t=>t.id===qcTask.id)?.curveSource?.id===draft.id);
  }
  const qcFail = await post('/admin/lims/qc', { taskId: qcTask.id, kind: 'parallel', data: { a: 46.5, b: 78.2 } }, lab3.token);
  check('平行样超差判 fail', qcFail.data?.verdict === 'fail', qcFail.data?.reason);
  const blockedReport = await post('/admin/lims/reports', { entrustId: entId }, admin.token);
  check('质控未通过 → 不许出报告', blockedReport.status === 400 && /质控/.test(msg(blockedReport)), msg(blockedReport));
  const qcPass = await post('/admin/lims/qc', { taskId: qcTask.id, kind: 'parallel', data: { a: 46.5, b: 46.9 } }, lab3.token);
  check('复测平行样通过（同任务同类型以最新一条为准）', qcPass.data?.verdict === 'pass', qcPass.data?.reason);
  const repeat = (b=46.9)=>post('/admin/lims/qc',{taskId:qcTask.id,kind:'parallel',data:{a:46.5,b}},lab3.token);
  const decideQc = (id,decision='approved',token=admin.token)=>post('/admin/lims/qc/'+id+'/review',{decision,note:'复核原始数据'},token);
  const qcInbox = async token=>(await get('/admin/lims/inbox',token)).data.rows.some(x=>x.kind==='qc' && x.refId===qcTask.id);
  check('复测关联失败记录',qcPass.data?.previousId===qcFail.data?.id && qcPass.data?.reviewState==='pending');
  check('复核待办排除本人',await qcInbox(admin.token) && !await qcInbox(lab3.token));
  check('禁止覆盖待复核记录',(await repeat()).status===409);
  check('禁止本人复核',(await decideQc(qcPass.data.id,'approved',lab3.token)).status===403);
  check('退回继续拦截',(await decideQc(qcPass.data.id,'returned')).data.reviewState==='returned' && await qcInbox(lab3.token));
  const corrected = await repeat();
  check('拒绝旧记录',(await decideQc(qcPass.data.id)).status===409);
  check('复核关闭待办',(await decideQc(corrected.data.id)).status<300 && !await qcInbox(admin.token));
  const qcSummary = await get(`/admin/lims/qc/summary?entrustId=${entId}`, lab1.token);
  check('质控汇总可查', qcSummary.status < 300, JSON.stringify(qcSummary.data).slice(0, 90));

  // ── 6. 任务三级签名（四眼原则） ────────────────────────────
  head('6. 任务签名链 cross → review → approve（换人）');
  for (const t of tasks) {
    const c = await post(`/admin/lims/tasks/${t.id}/sign`, { step: 'cross', password: lab1.password }, lab1.token);
    const cSame = await post(`/admin/lims/tasks/${t.id}/sign`, { step: 'review', password: lab1.password }, lab1.token);
    if (c.status < 300) ok(`校核 ${t.itemName}（任务 ${String(t.id).slice(-6)}）`, c.data?.status ?? '');
    else bad(`校核 ${t.itemName}（任务 ${String(t.id).slice(-6)}）`, msg(c));
    check(`同一人不能连签（校核→审核）`, cSame.status === 403 && /同一人/.test(msg(cSame)), msg(cSame));
    const rv = await post(`/admin/lims/tasks/${t.id}/sign`, { step: 'review', password: lab3.password }, lab3.token);
    const ap = await post(`/admin/lims/tasks/${t.id}/sign`, { step: 'approve', password: lab1.password }, lab1.token);
    check(`审核+批准 ${t.itemName}（任务 ${String(t.id).slice(-6)}）`, rv.status < 300 && ap.status < 300,
      `${rv.data?.status ?? msg(rv)} / ${ap.data?.status ?? msg(ap)}`);
  }
  // 错密码必须在一个"状态合法"的任务上测：状态校验先于密码校验，
  // 拿已批准的任务测只会得到"状态不对"，测不到密码分支（这一点本身就是设计正确的证据）
  const wrongPwd = await post(`/admin/lims/tasks/${ent2TaskId}/sign`, { step: 'cross', password: 'wrong-pass' }, admin.token);
  check('错密码不生成签名', wrongPwd.status === 400 && /密码/.test(msg(wrongPwd)), msg(wrongPwd));

  // ── 7. 原始记录附件（sha256 归档 + 复核） ─────────────────
  head('7. 原始记录附件（哈希归档）');
  const rawRecord = 'COD 原始记录\n样品,项目,测定值,单位,分析人\n'
    + samples.map((s, i) => `${s.code},COD,${plan[i].value},${plan[i].unit},王建国`).join('\n');
  const up = await fetch(`${BASE}/admin/lims/attachments?entity=task&entityId=${tasks[0].id}&filename=${encodeURIComponent('COD原始记录-e2e.csv')}`,
    { method: 'POST', headers: { Authorization: `Bearer ${lab3.token}`, 'Content-Type': 'text/csv' }, body: rawRecord });
  const upRaw = await up.json().catch(() => ({}));
  const upData = upRaw?.data ?? upRaw;
  check('上传原始记录', up.status < 300 && Boolean(upData.id), `${upData.name} · ${upData.sha256?.slice(0, 12)} · ${upData.size}B`);
  const verifyAttach = await post(`/admin/lims/attachments/${upData.id}/verify`, {}, lab1.token);
  check('哈希复核一致', verifyAttach.data?.ok === true || verifyAttach.data?.match === true, JSON.stringify(verifyAttach.data).slice(0, 100));

  // ── 8. 出报告 + 三级签发 ──────────────────────────────────
  head('8. 出报告 → 校核 → 审核 → 签发');
  const retestFixture = process.env.LIMS_TEST_FIXTURES==='1' && new URL(BASE).hostname==='127.0.0.1';
  if (retestFixture) {
    const taskId=entered['1-NH3N'].taskId;
    const base='/admin/lims/tasks/'+taskId+'/retest/';
    const send=(step,user,extra={})=>post(base+step,{note:'核对原始记录',...extra},user.token);
    const inbox=async user=>(await get('/admin/lims/inbox',user.token)).data.rows.find(x=>x.kind==='retest' && x.refId===taskId);
    check('超标待办',(await inbox(lab3))?.link.includes('mode=retest'));
    const stats=async()=>(await get('/admin/lims/dashboard',admin.token)).data.kpi;
    const before=await stats();
    check('正常结果禁止申请复检',(await post('/admin/lims/tasks/'+qcTask.id+'/retest/request',{note:'回归'},lab3.token)).status===400);
    const first=await send('request',lab3);
    check('超标申请',first.data?.status==='requested',msg(first));
    check('申请不能自行审批',(await send('approve',lab3,{id:first.data.id})).status===403);
    check('驳回并留痕',(await send('reject',admin,{id:first.data.id})).data.status==='rejected');
    const {id}=(await send('request',lab3)).data;
    check('过期申请不可审批',(await send('approve',admin,{id:first.data.id})).status===409);
    check('复检统计随申请增加',(await stats()).retesting===before.retesting+1);
    check('复检暂停出报告',/复检/.test(msg(await post('/admin/lims/reports',{entrustId:entId},admin.token))));
    check('批准生成编号',(await send('approve',admin,{id})).data.code?.startsWith('FJ-'));
    const issued=await post('/admin/lims/reagents/batches/'+testBatch+'/consume',{taskId,retestId:id,qty:1,purpose:'复检领用'},admin.token);
    check('复检单独领用',!!issued.data?.id,msg(issued));
    const measured=await send('measure',lab3,{id,value:'12.1',judge:'fail'});
    check('复检单独归集',measured.data.measurement?.resources?.costFen===1230);
    check('复检独立判定',measured.data.measurement?.judge==='pass',msg(measured));
    check('禁止重复录入',(await send('measure',lab3,{id,value:10})).status===409);
    check('检测员不可确认本人结果',(await send('confirm',lab3,{id,choice:'retest'})).status===403);
    check('必须明确选择结果来源',(await send('confirm',admin,{id})).status===400);
    check('最终确认',(await send('confirm',admin,{id,choice:'retest'})).data.status==='confirmed');
    const loaded=(await get('/admin/lims/tasks?taskId='+taskId,admin.token)).data.rows;
    check('按待办定位并核对原值',loaded.length===1 && loaded[0].result==='16.40' && loaded[0].retest?.measurement.result==='12.10');
    check('已确认统计更新',(await stats()).retested===before.retested+1);
    check('确认后禁止改选',(await send('confirm',admin,{id,choice:'original'})).status===409);
    check('确认移除待办',!await inbox(admin));
  }
  const rep = await post('/admin/lims/reports', { entrustId: entId, note: 'E2E 自动出具' }, admin.token);
  const repId = rep.data?.id;
  const repNo = rep.data?.no;
  check('生成报告（质控/批准双门禁通过）', rep.status < 300 && Boolean(repId),
    `${repNo} · ${JSON.stringify(rep.data?.stats)} · 质控 ${JSON.stringify(rep.data ? undefined : null) || '已核'}`);
  const pendingReport = async (token) => {
    const res = await get('/admin/lims/inbox',token);
    if (res.status !== 200) throw new Error('待办读取失败');
    return res.data.rows.find(n => n.kind === 'report' && n.refId === repId);
  };
  check('草稿进入校核待办', (await pendingReport(admin.token))?.title === '报告待校核');
  if (process.env.LIMS_TEST_FIXTURES === '1' && new URL(BASE).hostname === '127.0.0.1') {
    const attempt=()=>post(`/admin/lims/reports/${repId}/sign`,{step:'check',password:admin.password},admin.token);
    await repeat(80);
    check('出报告后新增质控失败仍拦截签批',/质控/.test(msg(await attempt())));
    const fresh=await repeat();
    check('复测待复核仍拦截签批',/质控/.test(msg(await attempt())));
    check('复核后恢复签批',(await decideQc(fresh.data.id)).status<300);
  }
  const reportPath='/admin/lims/reports/'+repId;
  const issue=async(id,version)=>post('/admin/lims/reports/'+id+'/delivery',{recipient:'回归客户',version},admin.token);
  const keyOf=res=>new URLSearchParams((res.data?.url||'').split('?')[1]).get('receipt');
  const pdf=(no,token)=>fetch(BASE+'/public/lims/delivery/'+no+'/pdf',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});
  const receipt=(no,token)=>post('/public/lims/delivery/'+no+'/receipt',{token,name:'测试签收人',agree:true});
  const waiting=async id=>(await get('/admin/lims/inbox',admin.token)).data.rows.find(x=>x.kind==='delivery'&&x.refId===id);
  check('草稿不能交付',(await issue(repId)).status===409);
  const s1 = await post(`/admin/lims/reports/${repId}/sign`, { step: 'check', password: admin.password }, admin.token);
  check('校核后排除本人，交给其他审核人', !(await pendingReport(admin.token)) && (await pendingReport(lab3.token))?.title === '报告待审核');
  const s2 = await post(`/admin/lims/reports/${repId}/sign`, { step: 'review', password: lab3.password }, lab3.token);
  check('审核后生成待批准提醒', (await pendingReport(admin.token))?.title === '报告待批准');
  const s3 = await post(`/admin/lims/reports/${repId}/sign`, { step: 'approve', password: admin.password }, admin.token);
  check('已签发移出报告待办', !(await pendingReport(lab1.token)));
  check('报告三级签发', s1.status < 300 && s2.status < 300 && s3.status < 300,
    `${s1.data?.status ?? msg(s1)} → ${s2.data?.status ?? msg(s2)} → ${s3.data?.status ?? msg(s3)}`);
  const repDetail = await get(`/admin/lims/reports/${repId}`, admin.token);
  const rd = repDetail.data ?? {};
  if (isolated) {
    check('报告冻结资源成本',rd.snapshot?.materialCosts?.costFen===3075);
    check('报告追溯批次',rd.snapshot?.samples.some(s=>s.rows.some(x=>x.resources?.materials?.some(m=>m.batch==='TRACE-001'))));
  }
  if (retestFixture) check('报告采用复检值并保留原始值',rd.snapshot?.samples.some(s=>s.rows.some(r=>r.retest?.original==='16.40' && r.result==='12.10' && r.judge==='pass')));
  if (usedCurve) check('报告快照保留旧曲线和原始响应',rd.snapshot?.samples.some(s=>s.rows.some(r=>r.curveSource?.id===usedCurve.id && r.curveSource.response===94)));
  // 字段名以接口为准：verify.code（16 位大写十六进制）/ verify.qr（二维码 base64）。
  // 原来这里用 `??` 兜底，code 有值就绿了，等于没验到二维码——断言必须两项都硬判。
  check('报告详情含验真码与二维码',
    /^[0-9A-F]{16}$/.test(String(rd.verify?.code ?? '')) && String(rd.verify?.qr ?? '').startsWith('data:image/png'),
    `code=${rd.verify?.code ?? '无'} · qr=${String(rd.verify?.qr ?? '').slice(0, 22)}…`);

  // ── 9. 公开验真（不带 token） ─────────────────────────────
  head('9. 公开验真（客户扫码视角，无登录）');
  const pub = await get(`/public/lims/verify/${encodeURIComponent(repNo)}`);
  check('公开接口可访问且有效', pub.status < 300 && (pub.data?.valid === true || pub.data?.ok === true), JSON.stringify(pub.data).slice(0, 120));
  const fake = await get(`/public/lims/verify/${encodeURIComponent('BG000000000000')}`);
  check('不存在的编号给出无效而不是 500', fake.status < 500 && fake.data?.valid !== true, JSON.stringify(fake.data).slice(0, 90));

  // ── 10. 作废 + 修订版 ────────────────────────────────────
  head('10. 作废报告 → 出修订版（supersedes 连接）');
  let deliveryToken;
  if (retestFixture) {
    check('已签发待交付',(await waiting(repId))?.title==='报告待交付');
    const file=await fetch(BASE+reportPath+'/pdf',{headers:{Authorization:'Bearer '+admin.token}});
    const bytes=Buffer.from(await file.arrayBuffer());
    check('正式 PDF 文件',file.ok && bytes.toString('ascii',0,5)==='%PDF-' && bytes.length>5000,String(file.status));
    if (process.env.LIMS_PDF_CHECK && file.ok) (await import('node:fs')).writeFileSync(process.env.LIMS_PDF_CHECK,bytes);
    check('登记打印操作',(await post(reportPath+'/print',{},admin.token)).status<300);
    const initial=keyOf(await issue(repId));
    check('领取凭据生成',!!initial);
    const detail=(await get(reportPath,admin.token)).data;
    check('详情不返回领取凭据',!!initial && !JSON.stringify(detail).includes(initial));
    check('打印和下载日志',['delivery.print','delivery.pdf'].every(a=>detail.deliveryLog.some(x=>x.action===a)));
    deliveryToken=keyOf(await issue(repId,detail.delivery.version));
    check('换发后旧链接失效',(await pdf(repNo,initial)).status===403);
    const current=(await get(reportPath,admin.token)).data.delivery;
    check('旧版本不得撤销',(await post(reportPath+'/revoke',{version:detail.delivery.version},admin.token)).status===409);
    await post(reportPath+'/revoke',{version:current.version},admin.token);
    check('撤销后原链接失效',(await pdf(repNo,deliveryToken)).status===403);
    const reset=(await get(reportPath,admin.token)).data.delivery;
    check('撤销后恢复未交付',reset.state==='open' && (await waiting(repId))?.title==='报告待交付');
    deliveryToken=keyOf(await issue(repId,reset.version));
    check('领取前不可签收',(await receipt(repNo,deliveryToken)).status===400);
    check('无凭据不可领取',(await pdf(repNo,null)).status===403);
  }
  const badVoid = await post(`/admin/lims/reports/${repId}/void`, { reason: '作废', password: admin.password }, admin.token);
  check('作废原因不足 4 字被拒', badVoid.status === 400, msg(badVoid));
  const v = await post(`/admin/lims/reports/${repId}/void`,
    { reason: 'E2E 回归：模拟客户反馈原始记录签字缺失，作废重出', password: admin.password }, admin.token);
  check('作废成功', v.data?.status === 'void', v.data?.no);
  if(retestFixture) check('作废后领取失效',(await pdf(repNo,deliveryToken)).status===403 && (await receipt(repNo,deliveryToken)).status===403);
  const pubVoid = await get(`/public/lims/verify/${encodeURIComponent(repNo)}`);
  check('验真页显示已作废', JSON.stringify(pubVoid.data).includes('void') || pubVoid.data?.valid === false,
    JSON.stringify(pubVoid.data).slice(0, 110));
  const rep2 = await post('/admin/lims/reports', { entrustId: entId, note: '修订版' }, admin.token);
  check('修订版生成并指向旧报告', rep2.status < 300 && Boolean(rep2.data?.supersedes),
    `${rep2.data?.no} supersedes ${rep2.data?.supersedes}`);

  // ── 11. 审计链验签 ───────────────────────────────────────
  head('11. 审计链哈希验签');
  const av = await post('/admin/lims/audit/verify', {}, admin.token);
  check('审计链完整', av.data?.ok === true, `records=${av.data?.count ?? av.data?.total ?? '?'} ${av.data?.message ?? ''}`);

  // ── 12. 仪器导入闭环（第二张单，全流程走导入） ────────────
  head('12. 仪器导入闭环（新单：采样→接样→导入→写入）');
  const csv = `COD 仪器导出\n样品编号,检测项目,单位,结果\n${s2s.code},化学需氧量,μg/L,52100\n${s2s.code},氨氮,mg/L,2.85\n`;
  if(isolated){
    await patch('/admin/lims/resources/equipment/'+asset,{verifyDue:'2020-01-01'},admin.token);
    const preview=await fetch(`${BASE}/admin/lims/import/instrument?filename=blocked.csv`,{method:'POST',headers:{Authorization:`Bearer ${lab1.token}`,'Content-Type':'text/csv'},body:csv+'\n'});
    const raw=await preview.json();
    const blocked=await post('/admin/lims/imports/'+(raw.data??raw).id+'/apply',{},lab1.token);
    check('仪器核查过期时导入逐行拒绝',blocked.data?.applied===0 && blocked.data?.stats?.failed===2,JSON.stringify(blocked.data?.stats));
    await patch('/admin/lims/resources/equipment/'+asset,{verifyDue:'2099-01-01'},admin.token);
  }
  const imp = await fetch(`${BASE}/admin/lims/import/instrument?filename=${encodeURIComponent('e2e-COD.csv')}&source=${encodeURIComponent('E2E 连华 5B-3C')}`,
    { method: 'POST', headers: { Authorization: `Bearer ${lab1.token}`, 'Content-Type': 'text/csv' }, body: csv });
  const impRaw = await imp.json().catch(() => ({}));
  const impData = impRaw?.data ?? impRaw;
  check('导入解析出 2 行可写', impData.stats?.rows === 2 && impData.stats?.ok === 2,
    JSON.stringify(impData.stats));
  const applied = await post(`/admin/lims/imports/${impData.id}/apply`, {}, lab1.token);
  check('确认写入并回填', applied.data?.applied === 2, JSON.stringify(applied.data?.stats ?? applied.data));
  const rows = applied.data?.rows ?? [];
  const codRow = rows.find((r) => r.itemName?.includes('化学需氧量'));
  const nhRow = rows.find((r) => r.itemName?.includes('氨氮'));
  check('导入走同一套换算/修约', codRow?.stored === '52.1' && nhRow?.stored === '2.85',
    `COD ${codRow?.stored} · 氨氮 ${nhRow?.stored}`);

  // ── 13. 工作台 KPI 与部署自检 ────────────────────────────
  head('13. 工作台与部署自检');
  const dash = await get('/admin/lims/dashboard', admin.token);
  const dd = dash.data ?? {};
  check('工作台 KPI 可取', dash.status < 300 && Boolean(dd.kpi ?? dd), Object.keys(dd).slice(0, 8).join(','));
  const dep = await get('/admin/lims/deployment', admin.token);
  const depItems = (dep.data?.checks ?? dep.data?.items ?? dep.data ?? []);
  check('部署自检项可枚举', Array.isArray(depItems) && depItems.length >= 5,
    Array.isArray(depItems) ? depItems.map((x) => `${x.label}=${x.ok ? 'ok' : 'no'}`).join(' ') : JSON.stringify(dep.data).slice(0, 120));

  // ── 14. 移动端待录入列表（分页 / 搜索 / 门禁）────────────
  head('14. 移动端待录入列表');
  const m1 = await get('/admin/lims/mobile/tasks?status=pending&limit=3', admin.token);
  const md = m1.data ?? {};
  check('移动端列表可分页', m1.status < 300 && (md.rows ?? []).length <= 3 && md.total >= (md.rows ?? []).length,
    `total=${md.total} rows=${(md.rows ?? []).length} hasMore=${md.hasMore}`);
  check('行上带限值与可选单位', Boolean(md.rows?.[0]?.limitOp) && (md.rows?.[0]?.unitOptions ?? []).includes(md.rows?.[0]?.unit),
    `${md.rows?.[0]?.limitOp} ${md.rows?.[0]?.limitValue} ${md.rows?.[0]?.unit} · ${(md.rows?.[0]?.unitOptions ?? []).join('/')}`);
  check('hasMore 与 total 自洽', md.hasMore === (md.total > (md.rows ?? []).length), `hasMore=${md.hasMore} total=${md.total}`);
  const m2 = await get(`/admin/lims/mobile/tasks?status=pending&keyword=${encodeURIComponent('YP')}&limit=50`, admin.token);
  const md2 = m2.data ?? {};
  check('关键词过滤生效', m2.status < 300 && (md2.rows ?? []).length > 0
    && (md2.rows ?? []).every((r) => String(r.sampleCode).includes('YP')),
    `total=${md2.total}`);
  const m3 = await get('/admin/lims/mobile/tasks?status=bogus', admin.token);
  check('非法状态被拒', m3.status === 400, `status=${m3.status}`);
  const m4 = await get('/admin/lims/mobile/tasks?status=pending&limit=1', lab1.token);
  check('实验室账号能看自己的待录入', m4.status < 300 && Number(m4.data?.total) >= 0,
    `status=${m4.status} total=${m4.data?.total ?? '-'}`);

  // ── 15. 桌面任务列表分页（不再静默截断 200 条）──────────
  head('15. 桌面任务列表分页');
  const t1 = await get('/admin/lims/tasks?limit=10&offset=0', admin.token);
  const td1 = t1.data ?? {};
  check('桌面任务列表返回总数', t1.status < 300 && Number(td1.total) >= (td1.rows ?? []).length && td1.limit === 10,
    `total=${td1.total} rows=${(td1.rows ?? []).length}`);
  const t2 = await get('/admin/lims/tasks?limit=10&offset=10', admin.token);
  const ids1 = new Set((td1.rows ?? []).map((r) => r.id));
  const overlap = (t2.data?.rows ?? []).filter((r) => ids1.has(r.id)).length;
  check('翻页不重复', overlap === 0, `overlap=${overlap}`);
  check('hasMore 与 total 自洽', td1.hasMore === (Number(td1.total) > (td1.rows ?? []).length),
    `hasMore=${td1.hasMore} total=${td1.total}`);

  // ── 16. 移动端签核（权限段 + 四眼）──────────────────────
  head('16. 移动端签核');
  const hm = await get('/admin/lims/mobile/home', lab1.token);
  const hp = hm.data?.perms ?? [];
  check('移动端返回本人权限段', Array.isArray(hp) && hp.some((x) => x.startsWith('lims:')),
    hp.join(','));
  const crossList = await get('/admin/lims/mobile/tasks?status=entered&limit=5', lab1.token);
  check('待校核列表可拉', crossList.status < 300 && Number(crossList.data?.total) >= 0,
    `status=${crossList.status} total=${crossList.data?.total ?? '-'}`);

  // ── 17. 部署探针 + 机构签章（上线前必过的两项）──────────
  head('17. 部署探针与机构签章');
  const dep2 = await get('/admin/lims/deployment', admin.token);
  const dchecks = dep2.data?.checks ?? [];
  check('自检每一项都带实测值', dchecks.length >= 6 && dchecks.every((c) => typeof c.value === 'string' && c.value.length > 0),
    dchecks.map((c) => `${c.key}:${c.ok ? 'ok' : 'no'}`).join(' '));
  const storeCheck = dchecks.find((c) => c.key === 'storage');
  check('对象存储是真写回读（不是只看环境变量）',
    Boolean(storeCheck?.value?.includes('回写校验') || storeCheck?.value?.includes('S3')),
    storeCheck?.value ?? '-');
  check('自检带检查时间', Boolean(dep2.data?.checkedAt), dep2.data?.checkedAt ?? '-');

  if (rep2.data?.id) {
    const s1 = await post(`/admin/lims/reports/${rep2.data.id}/sign`, { step: 'check', password: lab1.password }, lab1.token);
    const s2 = await post(`/admin/lims/reports/${rep2.data.id}/sign`, { step: 'review', password: lab3.password }, lab3.token);
    const s3 = await post(`/admin/lims/reports/${rep2.data.id}/sign`, { step: 'approve', password: admin.password }, admin.token);
    check('修订版走完三级签发', s1.status < 300 && s2.status < 300 && s3.status < 300,
      `${s1.data?.status} → ${s2.data?.status} → ${s3.data?.status}`);
    check('批准时生成机构签章', s3.data?.status === 'approved' && Boolean(s3.data?.seal) && s3.data?.sealProvider,
      `${s3.data?.sealProvider ?? '-'} ${String(s3.data?.seal ?? '').slice(0, 12)}…`);
    const pv2 = await get(`/public/lims/verify/${rep2.data.no}`);
    check('公开验真能复核签章', pv2.data?.seal?.ok === true && pv2.data?.valid === true,
      `seal.ok=${pv2.data?.seal?.ok} provider=${pv2.data?.seal?.provider}`);
    const det = await get(`/admin/lims/reports/${rep2.data.id}`, admin.token);
    if(retestFixture) {
      const {no,id}=rep2.data;
      check('修订版关联对比',Array.isArray(det.data.changes) && det.data.supersedesNo===repNo);
      const token=keyOf(await issue(id));
      check('等待客户签收',(await waiting(id))?.title==='报告待签收');
      const customerPdf=await pdf(no,token);
      check('领取修订版 PDF',customerPdf.ok && Buffer.from(await customerPdf.arrayBuffer()).toString('ascii',0,5)==='%PDF-');
      check('客户确认签收',!!(await receipt(no,token)).data?.receivedAt);
      check('签收后禁止重复使用',(await receipt(no,token)).status===403 && (await pdf(no,token)).status===403);
      check('签收关闭待办',!await waiting(id));
      check('签收信息可追溯',(await get('/admin/lims/reports/'+id,admin.token)).data.delivery.receivedBy==='测试签收人');
    }
    check('纸面数据带签章字段', Boolean(det.data?.seal?.value), String(det.data?.seal?.value ?? '').slice(0, 12));
  }

  // ── 汇总 ────────────────────────────────────────────────
  const fail = results.filter((r) => !r.ok);
  console.log(`\n${'='.repeat(60)}`);
  console.log(`总计 ${results.length} 项断言：通过 ${results.length - fail.length}，失败 ${fail.length}`);
  if (fail.length) {
    console.log('失败清单：');
    fail.forEach((f, i) => console.log(`  ${i + 1}. ${f.step} — ${f.detail}`));
  }
  console.log(`${'='.repeat(60)}`);
  process.exit(fail.length ? 1 : 0);
}

main().catch((e) => {
  console.error('\n脚本异常终止：', e?.message ?? e);
  process.exit(2);
});
