// Exercise the real Vue setup functions with a memory renderer, no browser dependency.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const req = require('node:module').createRequire(require.resolve('../apps/web/package.json'));
const vue = req('vue');
const {parse, compileScript} = req('vue/compiler-sfc');
const ts = req('typescript');
const read = name => fs.readFileSync(__dirname+'/../apps/web/src/views/admin/'+name, 'utf8');
const storage = () => {
  const entries = new Map();
  return { getItem:k=>entries.get(k), setItem:(k,v)=>entries.set(k,v), removeItem:k=>entries.delete(k) };
};
global.window = new EventTarget();
window.setTimeout = (...args)=>setTimeout(...args).unref();
window.clearTimeout = clearTimeout;
global.localStorage = storage();
global.sessionStorage = storage();
global.document = {querySelector:()=>null};
const route = vue.reactive({path:'/admin/lims/system/users',name:'lims-users',meta:{},query:{}});
const user = {id:'readonly',role:'lab',perms:['system:user']};
let boot = {user, menuTree:[{group:'系统设置',items:[{path:route.path,title:'用户管理'}]}]};
const calls = [];
const navigation = [];
const inbox = Array.from({length:7},(_,i)=>({
  kind:i<6?'stock':'report', id:'id'+i, refId:'item'+i, readAt:null,
  link:'/admin/lims/reagents?focus=item'+i,
}));
const api = {
  getBootstrap:async()=>boot,
  inboxApi:{
    list:async()=> {
      const rows = boot.user.id===user.id ? inbox.map(r=>({...r})) : [];
      return {rows,summary:{unread:rows.filter(r=>!r.readAt).length,total:rows.length}};
    },
    read:async ids=>{for (const item of inbox) if (ids.includes(item.id)) item.readAt='read'},
  },
  adminApi:new Proxy({}, {get:(_,name)=>async()=>{calls.push(name);return []}}),
};
const pendingCurve = {id:'cv1',status:'pending',points:[],submittedBy:'lab03',version:'v1'};
let reviewer = 'lab03', decision;
const curveModule = {
  limsCurveApi:{
    meta:async()=>({account:reviewer,canManage:true,items:[]}),
    list:async()=>({rows:[pendingCurve]}),
    detail:async id=>({...pendingCurve,id}),
    decide:async (...args)=>{decision=args;return {...pendingCurve,status:'active'}},
  },
  limsReagentApi:{usableBatches:async()=>({rows:[]})}
};
function evaluate(src) {
  const code = ts.transpileModule(src.replaceAll('import.meta.env.VITE_PRODUCT', JSON.stringify(process.env.VITE_PRODUCT ?? 'platform')),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports = {};
  new Function('exports','require',code)(exports, name=>({
    vue, 'vue-router':{useRoute:()=>route,useRouter:()=>({push:q=>navigation.push(q)})}, './admin-api':api, './lims-api':curveModule, '@/stores/screen':{},
  })[name]);
  return exports;
}
const {createApp} = vue.createRenderer({
  createElement:()=>({}),createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){},
});
const tick = () => new Promise(r=>setImmediate(r));
async function mount(file, props={}) {
  const component = evaluate(compileScript(parse(read(file),{filename:file}).descriptor,{id:'test'}).content).default;
  component.render = ()=>null;
  const app = createApp(component,props);
  const vm = app.mount({}).$.setupState;
  await tick();
  return [vm,()=>app.unmount()];
}
(async()=>{
  let [vm,close] = await mount('LimsLayout.vue');
  assert(vm.allowed(route.path));
  assert.equal(vm.tabs.length,1);
  vm.toggleGroup('系统设置');
  close();
  [vm,close] = await mount('LimsLayout.vue');
  assert.deepEqual(vm.folded,['系统设置']);
  vm.selectPath(route.path);
  assert.deepEqual(vm.folded,[]);
  assert.equal(vm.bell.unread,7);
  assert.equal(vm.pages,2);
  vm.page=2;
  assert.equal(vm.visibleItems.length,2);
  vm.filter='report';
  await tick();
  assert.equal(vm.page,1);
  assert.equal(vm.visibleItems.length,1);
  vm.filter='stock';
  boot.menuTree[0].items.push({path:'/admin/lims/reagents',title:'试剂耗材'});
  await vm.openNotice(vm.items[0]);
  assert.deepEqual(navigation,[{path:'/admin/lims/reagents',query:{focus:'item0'}}]);
  assert.equal(vm.bell.unread,6);
  await vm.readAllNotices();
  assert.equal(vm.bell.unread,0);
  assert.equal(vm.bell.total,7);
  vm.unreadOnly=true;
  assert.equal(vm.items.length,0);
  vm.toggleGroup('系统设置');
  boot = {user:{id:'other',role:'lab',perms:[]},menuTree:[]};
  await vm.syncAccess();
  assert(!vm.allowed(route.path));
  assert.equal(vm.bell.rows.length,0);
  assert.deepEqual(vm.tabs,[]);
  assert.deepEqual(vm.folded,[]);
  close();
  boot = {user,menuTree:[]};
  [vm,close] = await mount('AdminSystemPage.vue');
  assert.deepEqual(calls,['users']);
  assert(!vm.canCreate && !vm.can('system:user:update'));
  close();
  boot = {user:{id:'admin',role:'admin',perms:[]},menuTree:[]};
  [vm,close] = await mount('AdminSystemPage.vue');
  assert(vm.canCreate && vm.can('system:user:update'));
  close();
  const redirects = [];
  global.location = {hash:'#'+route.path,pathname:'/',replace:url=>redirects.push(url)};
  route.query = {focus:'cv1'};
  [vm,close] = await mount('AdminLimsCurves.vue');
  assert.equal(vm.editor.id,'cv1');
  assert.equal(vm.editable,false);
  assert.equal(vm.independent,false);
  close();
  reviewer = 'admin';
  [vm,close] = await mount('AdminLimsCurves.vue');
  assert.equal(vm.independent,true);
  vm.opinion = '通过';
  await vm.decide('activate');
  assert.deepEqual(decision,['cv1','activate','v1','通过']);
  assert.equal(vm.editor.status,'active');
  close();
  route.query = {};
  let reviewArgs;
  curveModule.limsApi = {
    sampleDetail:async()=>({sample:{id:'s',status:'stored',retention:{phase:'pending',pending:{id:'a',applicantId:'sender'}}},events:[]}),
    retain:async(...args)=>{reviewArgs=args},
  };
  const props={sampleId:'s',canMove:true,canDecide:true,meId:'sender'};
  [vm,close]=await mount('AdminLimsSampleDrawer.vue',props);
  assert.equal(vm.reviewing,false);
  close();
  [vm,close]=await mount('AdminLimsSampleDrawer.vue',{...props,meId:'reviewer'});
  assert.equal(vm.reviewing,true);
  vm.draft.note='留样审批';
  vm.draft.password='test';
  await vm.retain('approve');
  assert.deepEqual(reviewArgs,['s','approve',{requestId:'a',password:'test',note:'留样审批'}]);
  assert.equal(vm.draft.password,'');
  close();
  // Public verification alone must not trigger delivery or sign on the client's behalf.
  route.query={no:'BG001',d:'digest',receipt:'sample-link'};
  curveModule.verifyPublicReport=async no=>({no,found:true,valid:true});
  let receiptBody, clicked=false;
  document.createElement=()=>({click(){clicked=true}});
  global.fetch=async(url,opts)=>{
    const payload=JSON.parse(opts.body);
    assert.equal(payload.token,route.query.receipt);
    if(url.endsWith('/pdf')) return {ok:true,blob:async()=>new Blob(['%PDF-'])};
    receiptBody=payload;
    return {ok:true};
  };
  [vm,close]=await mount('LimsVerify.vue');
  assert.equal(vm.downloaded,false);
  assert.equal(receiptBody,undefined);
  const originalTimeout=global.setTimeout;
  global.setTimeout=(...args)=>originalTimeout(...args).unref();
  try { await vm.claim('pdf'); } finally { global.setTimeout=originalTimeout; }
  assert(clicked && vm.downloaded);
  assert.equal(receiptBody,undefined);
  vm.signer='签收测试'; vm.agree=true;
  await vm.claim('receipt');
  assert(vm.signed && receiptBody.agree && receiptBody.name==='签收测试');
  close();
  route.query={};
  const client = evaluate(read('admin-api.ts'));
  global.fetch = async()=>({status:403});
  await client.adminFetch('/api/admin/users');
  assert.equal(redirects.length,0);
  global.fetch = async()=>({status:401});
  await Promise.all([client.adminFetch('/api/admin/users'),client.adminFetch('/api/admin/roles')]);
  assert.equal(redirects.length,1);
  assert.match(redirects[0],/lims\/login\?expired=1/);
  console.log('LIMS component and session checks passed');
})().catch(e=>{console.error(e);process.exit(1)});
