import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.SSAI_BASE;
assert(process.env.LIMS_TEST_FIXTURES === '1' && new URL(base).hostname === '127.0.0.1');
let checks = 0;
async function call(path, token, body, status = body ? 201 : 200) {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token ? {Cookie:'ssai_sess='+token} : {}) },
  });
  const data = await res.json();
  assert.equal(res.status, status, path+' '+res.status+' '+(data.message ?? ''));
  checks++;
  return data;
}
const login = async account => (await call('/auth/login', null, {account,password:'Lab@1234'},200)).data.token;
const manager = await login('lab03');
const staff = await login('lab01');
const api = (path,body,status,token=manager) => call('/admin/lims/'+path,token,body,status);
const record = (path,action,version='',extra={},status=201,token=manager) =>
  api('operations/'+path,{action,version,note:'回归验证',...extra},status,token);
const code = randomUUID().slice(0,8);
const due = new Date(Date.now()+12*86400000).toISOString().slice(0,10);
const eq = (await api('resources/equipment',{name:'回归设备',code,calibrateDue:'2000-01-01'})).id;
const e = 'equipment/'+eq;
await record(e,'use','',{},403,staff);
await record(e,'use','',{},400);
await record(e,'calibrate','',{due:'2099-02-30',org:'测试机构'},400);
const cal = await record(e,'calibrate','',{due,org:'测试机构'});
const verify = await record(e,'verify',cal.id,{due});
const use = await record(e,'use',verify.id);
const repair = await record(e,'repair',use.id);
await record(e,'use',repair.id,{},400);
await record(e,'restore',use.id,{},409);
await record(e,'restore',repair.id);
const equipment = (await api('resources/equipment')).rows.find(r=>r.id===eq);
assert.equal(equipment.status,'在用');
assert.equal(equipment.expiryState,'soon');
assert.equal(equipment.verifyState,'soon');
assert.equal((await api('operations/'+e)).length,5);
const supplier = await api('resources/suppliers',{name:'测试供应商'+code,supplierType:'物料供应商'});
const item = await api('reagents',{name:'试剂'+code,kind:'consumable'});
const entry = 'reagents/'+item.id;
const batch = await api(entry+'/batches',{supplierId:supplier.id,batchNo:code,qtyIn:2});
const consume = 'reagents/batches/'+batch.id+'/consume';
const stock = async ()=>(await api(entry)).batches[0];
await api(consume,{qty:1,purpose:'用量测试',taskId:'missing'},400);
await api(consume,{qty:0.0001,purpose:'小数位'},400);
assert.equal((await stock()).qtyLeft,2);
const issue = await api(consume,{qty:2,purpose:'用量测试'});
assert.equal((await stock()).status,'depleted');
const r = 'returns/'+issue.id;
const partial = await record(r,'return','',{qty:0.8});
assert.equal((await stock()).qtyLeft,0.8);
await record(r,'return','',{qty:0.8},409);
await record(r,'return',partial.id,{qty:1.3},400);
await record(r,'return',partial.id,{qty:1.2});
assert.equal((await stock()).qtyLeft,2);
assert.equal((await api(entry)).uses[0].returned,2);
const expired = await api(entry+'/batches',{supplierId:supplier.id,batchNo:code+'x',qtyIn:3,expireAt:'2001-03-01'});
assert.equal((await api(entry)).reagent.stock,2);
await api('reagents/batches/'+expired.id+'/consume',{qty:1,purpose:'效期测试'},400);
const issue2 = await api(consume,{qty:1,purpose:'隔离测试'});
const quarantine = await fetch(base+'/admin/lims/reagents/batches/'+batch.id,{
  method:'PATCH',headers:{'Content-Type':'application/json',Cookie:'ssai_sess='+manager},
  body:JSON.stringify({status:'quarantine',note:'批次待查'}),
});
assert.equal(quarantine.status,200);
await record('returns/'+issue2.id,'return','',{qty:1},400);
assert.equal((await api(entry)).reagent.stock,0);
const point = (await api('env')).points.find(p=>p.status==='on' && p.tempMax && p.tempMin);
const pointId=point.id;
const reading = await api('env/readings',{pointId,temp:point.tempMax+1});
assert.equal(reading.verdict,'fail');
const a = 'alarms/'+reading.id;
const first = await record(a,'correct','',{},201,staff);
await record(a,'close',first.id,{},403,staff);
await record(a,'close',first.id,{},400);
const reject = await record(a,'reject',first.id);
await api('env/readings',{pointId,temp:(point.tempMin+point.tempMax)/2});
const corrected = await record(a,'correct',reject.id,{},201,staff);
await record(a,'close',corrected.id,{},400);
await api('env/readings',{pointId,temp:(point.tempMin+point.tempMax)/2});
await record(a,'close',corrected.id);
assert.equal((await api('env')).alarms.find(x=>x.id===reading.id).stage,'close');
assert.equal((await api('operations/'+a))[0].actor,'lab03');
console.log(checks+' equipment, inventory and alarm API checks passed');
