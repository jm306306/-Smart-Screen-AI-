// Run against a disposable local test database only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const base = process.env.SSAI_BASE;
assert(base && ['localhost','127.0.0.1'].includes(new URL(base).hostname) && process.env.LIMS_TEST_FIXTURES === '1');
let count = 0;
async function api(token, path, method = 'GET', body, status = method === 'POST' ? 201 : 200) {
  const r = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Cookie: 'ssai_sess=' + token } : {}) },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  assert.equal(r.status, status, method + ' ' + path + ' ' + r.status + ' ' + (data.message || ''));
  count++;
  return data;
}
const login = async (account, password) => (await api('', '/auth/login','POST',{account,password},200)).data.token;
const admin = await login('admin','Admin@123');
const lab = await login('lab01','Lab@1234');
const manager = await login('lab03','Lab@1234');
const boot = '/admin/bootstrap?product=lims';
const menus = async t => (await api(t,boot)).menuTree.flatMap(group => group.items.map(item => item.path));
await api('',boot,'GET',undefined,401);
await api(lab,'/admin/lims/organization','GET',undefined,403);
await api(manager,'/admin/lims/organization');
assert((await menus(manager)).includes('/admin/lims/organization'));
assert(!(await menus(lab)).includes('/admin/lims/organization'));
for(const part of ['users','roles','dicts','audit','configs']) {
  assert((await menus(admin)).includes('/admin/lims/system/'+part));
  await api(admin,'/admin/'+part);
  await api(lab,'/admin/'+part,'GET',undefined,403);
}
await api('', '/assets/auth/proj-demo-a/endpoints?env=' + encodeURIComponent('演示环境'));
const dict = await api(admin,'/admin/dicts','POST',{dictType:'lab_test',label:'回归字典',value:'lab_test'});
await api(admin,'/admin/dicts/'+dict.id,'PATCH',{label:'已更新'});
assert((await api(admin,'/admin/dicts')).some(d=>d.id===dict.id && d.label==='已更新'));
await api(admin,'/admin/dicts/'+dict.id,'DELETE');
assert(!(await api(admin,'/admin/dicts')).some(d=>d.id===dict.id));
const [config] = await api(admin,'/admin/configs');
const configPath = '/admin/configs/'+encodeURIComponent(config.key);
await api(admin,configPath,'PATCH',{value:'test'});
assert.equal((await api(admin,'/admin/configs')).find(c=>c.key===config.key).value,'test');
await api(admin,configPath,'PATCH',{value:config.value});
const account = 'test'+randomUUID().slice(0,8);
const password = randomUUID()+'Ab1';
const perms = ['admin:console','lims:entrust','system:user'];
const role = await api(admin,'/admin/roles','POST',{code:account,name:'测试只读角色',perms});
const user = await api(admin,'/admin/users','POST',{name:'回归用户',account,password,roleIds:[role.id],org:'测试部门',phone:'13800000000'});
const token = await login(account,password);
assert((await menus(token)).includes('/admin/lims/system/users'));
await api(token,'/admin/users');
await api(token,'/admin/permissions','GET',undefined,403);
await api(token,'/admin/roles','GET',undefined,403);
await api(token,'/admin/users/'+user.id,'PATCH',{name:'未授权修改'},403);
const setRole = body => api(admin,'/admin/roles/'+role.id,'PATCH',body);
await setRole({perms:[...perms,'system:user:update']});
await api(token,'/admin/users/'+user.id,'PATCH',{name:'已更新',actor:'admin'});
await api(token,'/admin/users/'+user.id,'PATCH',{roleIds:['r-admin']},403);
const log = await api(admin,'/admin/audit?actor='+account);
assert(log.items.some(row=>row.actor===account && row.targetId===user.id && row.action==='system.user.update'));
await setRole({perms:perms.slice(0,2)});
assert(!(await menus(token)).includes('/admin/lims/system/users'));
await api(token,'/admin/users','GET',undefined,403);
await api(token,'/auth/me');
await setRole({status:'disabled'});
await api(token,boot,'GET',undefined,401);
await setRole({status:'enabled'});
const t = await login(account,password);
const setUser = body => api(admin,'/admin/users/'+user.id,'PATCH',body);
await setUser({status:'disabled'});
await setUser({status:'enabled'});
await api(t,'/auth/me','GET',undefined,401);
const saved = (await api(admin,'/admin/users')).find(u=>u.id===user.id);
assert.equal(saved.org,'测试部门');
assert.equal(saved.phone,'13800000000');
const t2 = await login(account,password);
await api(t2,'/auth/logout','POST',{},200);
await api(t2,'/auth/me','GET',undefined,401);
const t3 = await login(account,password);
await api(admin,'/admin/users/'+user.id+'/reset-password','POST',{password:password+'2'},200);
await api(t3,'/auth/me','GET',undefined,401);
await api(admin,'/admin/users/'+user.id,'DELETE');
await api(admin,'/admin/roles/'+role.id,'DELETE');
console.log(count+' access checks passed');
