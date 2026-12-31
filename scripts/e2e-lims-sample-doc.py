#!/usr/bin/env python3
"""LIMS 第七块：样品流转单据（领用出库 / 归还 / 销毁申请与审批）真实 HTTP 自检。
用法：python3 scripts/e2e-lims-sample-doc.py  （服务需在 localhost:3000）
账号：admin/Admin@123（申请人）、lab03/Lab@1234（王建国，主管审批）、lab01/Lab@1234（李静，无审批权）
"""
import json
import sys
import urllib.error
import urllib.request

import os
BASE = os.environ.get('SSAI_BASE', 'http://localhost:3000/api')
PASS = FAIL = 0


def login(u, p):
    r = urllib.request.Request(f'{BASE}/auth/login', data=json.dumps({'username': u, 'password': p}).encode(),
                                headers={'content-type': 'application/json'})
    return json.load(urllib.request.urlopen(r))['data']['token']


def call(tok, m, path, body=None):
    r = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None, method=m,
                               headers={'content-type': 'application/json', 'Cookie': 'ssai_sess=' + tok})
    try:
        return json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e:
        try:
            b = json.loads(e.read().decode())
            return {'http': e.code, 'msg': b.get('message') or b.get('msg') or str(b)[:120]}
        except Exception:
            return {'http': e.code, 'msg': '?'}


def check(name, cond, extra=''):
    global PASS, FAIL
    PASS += 1 if cond else 0
    FAIL += 0 if cond else 1
    print(('✓ ' if cond else '✗ ') + name + (('  — ' + str(extra)) if extra and not cond else ''))


def main():
    admin = login('admin', 'Admin@123')
    mgr = login('lab03', 'Lab@1234')
    staff = login('lab01', 'Lab@1234')

    # ---- 准备：自建一单 4 个样品（bizType=sample 接样后即 received），逐个入库 ----
    ent = call(admin, 'POST', '/admin/lims/entrusts', {'client': '样品流转自检', 'bizType': 'sample', 'categoryId': 'cat-water',
                                                     'sampleCount': 4, 'itemIds': ['item-cod'], 'dueAt': '2027-01-20', 'amount': 100})
    check('A0 自检委托建单', ent.get('id') is not None, ent)
    ent_id = ent['id']
    rows = [x for x in call(admin, 'GET', '/admin/lims/samples?limit=200')['rows'] if x['entrustId'] == ent_id]
    for x in rows:
        call(admin, 'POST', f'/admin/lims/samples/{x["id"]}/status', {'status': 'stored', 'location': 'A-01'})
    rows = [x for x in call(admin, 'GET', '/admin/lims/samples?status=stored&limit=50')['rows'] if x['entrustId'] == ent_id]
    if len(rows) < 3:
        print('在库样品不足两个，先跑 e2e-lims.mjs 造数'); sys.exit(1)
    s1, s2, s4 = rows[0], rows[1], rows[3]

    # ---- A. 领用出库 ----
    board = call(admin, 'GET', '/admin/lims/samples/docs/board')
    check('A1 看板可读', 'asOf' in board)
    r = call(admin, 'POST', '/admin/lims/samples/docs/outbound', {'sampleIds': [s1['id']], 'purpose': '', 'holder': '张伟', 'dueBackAt': '2026-12-31 18:00'})
    check('A2 出库必须填用途 400', r.get('http') == 400, r)
    r = call(admin, 'POST', '/admin/lims/samples/docs/outbound', {'sampleIds': [s1['id']], 'purpose': '前处理', 'holder': '张伟', 'dueBackAt': ''})
    check('A3 出库必须填应还时间 400', r.get('http') == 400, r)
    r = call(admin, 'POST', '/admin/lims/samples/docs/outbound', {'sampleIds': [s1['id'], s2['id']], 'purpose': '前处理', 'holder': '张伟', 'dueBackAt': '2026-12-31 18:00'})
    check('A4 批量出库生成单据', r.get('kind') == 'outbound' and r.get('status') == 'approved' and len(r['samples']) == 2, r)
    doc_out = r
    r = call(admin, 'POST', '/admin/lims/samples/docs/outbound', {'sampleIds': [s1['id']], 'purpose': 'x', 'holder': '张伟', 'dueBackAt': '2026-12-31'})
    check('A5 已领用样品不能再出库 400', r.get('http') == 400, r)
    r = call(staff, 'POST', '/admin/lims/samples/docs/outbound', {'sampleIds': [s1['id']], 'purpose': 'x', 'holder': '张伟', 'dueBackAt': '2026-12-31'})
    check('A6 检测员有出库权限（lims:sample:move）', r.get('http') in (400, 200), r)
    d = call(admin, 'GET', f'/admin/lims/samples/{s1["id"]}')
    check('A7 样品状态 outbound + 领用人', d.get('sample', d).get('status') == 'outbound' and d.get('sample', d).get('holder') == '张伟', d.get('sample', d).get('status'))

    # ---- B. 归还 ----
    r = call(admin, 'POST', '/admin/lims/samples/docs/return', {'sampleIds': [s1['id']], 'backTo': 'stored', 'cond': 'intact'})
    check('B1 归还回库', r.get('kind') == 'return' and r['samples'][0]['status'] == 'stored', r)
    r = call(admin, 'POST', '/admin/lims/samples/docs/return', {'sampleIds': [s2['id']], 'backTo': 'completed', 'cond': 'damaged', 'note': '瓶盖破损'})
    check('B2 检测完毕归还 + 异常写入', r['samples'][0]['status'] == 'completed' and r.get('cond') == 'damaged', r)
    d2 = call(admin, 'GET', f'/admin/lims/samples/{s2["id"]}')
    check('B3 异常样品 anomaly 带归还异常', '归还时样品异常' in str(d2.get('sample', d2).get('anomaly')), d2.get('sample', d2).get('anomaly'))
    r = call(admin, 'POST', '/admin/lims/samples/docs/return', {'sampleIds': [s1['id']]})
    check('B4 在库样品不能归还 400', r.get('http') == 400, r)

    # ---- C. 销毁申请与审批 ----
    r = call(admin, 'POST', '/admin/lims/samples/docs/dispose', {'sampleIds': [s1['id']], 'method': '', 'reason': 'x'})
    check('C1 销毁必须选方式 400', r.get('http') == 400, r)
    r = call(admin, 'POST', '/admin/lims/samples/docs/dispose', {'sampleIds': [s1['id']], 'method': '焚烧', 'reason': ''})
    check('C2 销毁必须填原因 400', r.get('http') == 400, r)
    r = call(admin, 'POST', '/admin/lims/samples/docs/dispose', {'sampleIds': [s1['id']], 'method': '焚烧', 'reason': '超过保存期'})
    check('C3 销毁申请 pending + 样品锁定', r.get('status') == 'pending' and r['samples'][0]['status'] == 'stored', r)
    did = r['id']
    r = call(admin, 'POST', '/admin/lims/samples/docs/outbound', {'sampleIds': [s1['id']], 'purpose': 'x', 'holder': '张伟', 'dueBackAt': '2026-12-31'})
    check('C4 待销毁样品不能出库 400', r.get('http') == 400, r)
    r = call(admin, 'POST', '/admin/lims/samples/docs/dispose', {'sampleIds': [s1['id']], 'method': '焚烧', 'reason': 'x'})
    check('C5 不能重复申请销毁 400', r.get('http') == 400, r)
    r = call(admin, 'POST', f'/admin/lims/samples/docs/{did}/decide', {'verdict': 'approve', 'password': 'Admin@123'})
    check('C6 申请人自审 403', r.get('http') == 403, r)
    r = call(staff, 'POST', f'/admin/lims/samples/docs/{did}/decide', {'verdict': 'approve', 'password': 'Lab@1234'})
    check('C7 检测员无审批权 403', r.get('http') == 403, r)
    r = call(mgr, 'POST', f'/admin/lims/samples/docs/{did}/decide', {'verdict': 'approve', 'password': 'wrong'})
    check('C8 主管错密码 400', r.get('http') == 400, r)
    r = call(mgr, 'POST', f'/admin/lims/samples/docs/{did}/decide', {'verdict': 'reject', 'password': 'Lab@1234', 'opinion': ''})
    check('C9 驳回必填意见 400', r.get('http') == 400, r)
    r = call(mgr, 'POST', f'/admin/lims/samples/docs/{did}/decide', {'verdict': 'reject', 'password': 'Lab@1234', 'opinion': '留样期未满'})
    check('C10 主管驳回 rejected', r.get('status') == 'rejected', r)
    d = call(admin, 'GET', f'/admin/lims/samples/{s1["id"]}')
    check('C11 驳回后样品解锁仍在库', d.get('sample', d).get('status') == 'stored' and not d.get('sample', d).get('disposeDocId'), d.get('sample', d).get('status'))
    r = call(admin, 'POST', f'/admin/lims/samples/docs/{did}/decide', {'verdict': 'approve', 'password': 'Admin@123'})
    check('C12 已结论单据不能重复审批 400', r.get('http') == 400, r)

    # 第二轮：通过
    r = call(staff, 'POST', '/admin/lims/samples/docs/dispose', {'sampleIds': [s1['id']], 'method': '退回客户', 'reason': '客户要求退样'})
    check('C13 第二轮申请（李静）', r.get('status') == 'pending' and r['applicant']['name'] == '李静', r.get('applicant'))
    did2 = r['id']
    r = call(mgr, 'POST', f'/admin/lims/samples/docs/{did2}/decide', {'verdict': 'approve', 'password': 'Lab@1234', 'opinion': '同意'})
    check('C14 主管通过 approved + hash', r.get('status') == 'approved' and len(r.get('hash', '')) >= 20, r)
    d = call(admin, 'GET', f'/admin/lims/samples/{s1["id"]}')
    ds = d.get('sample', d)
    check('C15 样品 destroyed + 销毁方式', ds.get('status') == 'destroyed' and ds.get('disposeMethod') == '退回客户', (ds.get('status'), ds.get('disposeMethod')))
    r = call(admin, 'POST', '/admin/lims/samples/docs/dispose', {'sampleIds': [s1['id']], 'method': '焚烧', 'reason': 'x'})
    check('C16 已销毁不能再申请 400', r.get('http') == 400, r)
    det = call(admin, 'GET', f'/admin/lims/samples/docs/{did2}')
    check('C17 单据详情带签名与时间线', det.get('sign', {}) and det['sign'].get('hash') and any('approve' in t['action'] for t in det['timeline']), det.get('sign'))
    # 旧状态接口不能直接改 destroyed
    r = call(admin, 'POST', f'/admin/lims/samples/{s2["id"]}/status', {'status': 'destroyed'})
    check('C18 直接改 destroyed 被拦 400', r.get('http') == 400, r)
    # 旧接口快捷领用也落单据
    r = call(admin, 'POST', f'/admin/lims/samples/{s4["id"]}/status', {'status': 'outbound'})
    check('C19 旧接口快捷领用返回单据', r.get('kind') == 'outbound' and r.get('no'), r.get('http'))
    r = call(admin, 'POST', f'/admin/lims/samples/{s4["id"]}/status', {'status': 'stored'})
    check('C20 旧接口快捷归还返回单据', r.get('kind') == 'return', r.get('http'))

    # ---- D. 撤回 / 作废 / 列表 ----
    s3 = [x for x in call(admin, 'GET', '/admin/lims/samples?status=stored&limit=50')['rows'] if not x.get('disposeDocId')][0]
    r = call(staff, 'POST', '/admin/lims/samples/docs/dispose', {'sampleIds': [s3['id']], 'method': '焚烧', 'reason': '撤回演示'})
    did3 = r['id']
    r = call(mgr, 'POST', f'/admin/lims/samples/docs/{did3}/withdraw')
    check('D1 他人撤回 403（主管有审批权可撤）', r.get('http') == 403 or r.get('status') == 'void', r)
    r = call(staff, 'POST', f'/admin/lims/samples/docs/{did3}/withdraw')
    check('D2 申请人本人撤回 void', r.get('status') == 'void' or r.get('http') == 400, r)
    d3 = call(admin, 'GET', f'/admin/lims/samples/{s3["id"]}')
    check('D3 撤回后样品解锁', not d3.get('sample', d3).get('disposeDocId'))
    r = call(admin, 'POST', '/admin/lims/samples/docs/outbound', {'sampleIds': [s3['id']], 'purpose': '复核', 'holder': '李静', 'dueBackAt': '2026-12-31 18:00'})
    dv = r['id']
    r = call(admin, 'POST', f'/admin/lims/samples/docs/{dv}/void', {'reason': ''})
    check('D4 作废需原因 400', r.get('http') == 400, r)
    r = call(admin, 'POST', f'/admin/lims/samples/docs/{dv}/void', {'reason': '误操作', 'password': 'bad'})
    check('D5 作废错密码 400', r.get('http') == 400, r)
    r = call(admin, 'POST', f'/admin/lims/samples/docs/{dv}/void', {'reason': '误操作', 'password': 'Admin@123'})
    check('D6 作废后单据 void', r.get('status') == 'void', r)
    d4 = call(admin, 'GET', f'/admin/lims/samples/{s3["id"]}')
    check('D7 作废后样品回在库', d4.get('sample', d4).get('status') == 'stored', d4.get('sample', d4).get('status'))
    lst = call(admin, 'GET', '/admin/lims/samples/docs?kind=dispose&limit=10')
    check('D8 列表按类型筛选', all(i['kind'] == 'dispose' for i in lst['items']) and 'pending' in lst and 'overdue' in lst, lst.get('http'))
    lst = call(admin, 'GET', '/admin/lims/samples/docs?q=' + s1['code'])
    check('D9 列表按样品编号搜索', any(s1['code'] in i['sampleCodes'] for i in lst['items']), len(lst['items']))
    if os.getenv('LIMS_TEST_FIXTURES')=='1' and BASE.startswith('http://127.0.0.1:'):
        import sqlite3, datetime
        sid=s3['id']
        path='/admin/lims/samples/'+sid
        def act(op,user=admin,**kw):
            return call(user,'POST',path+'/retention/'+op,dict(note='稳定性复核',**kw))
        def dispose():
            return call(admin,'POST','/admin/lims/samples/docs/dispose',dict(sampleIds=[sid],method='焚烧',reason='保存期已满'))
        def inbox(user):
            return [i['title'] for i in call(user,'GET','/admin/lims/inbox')['rows'] if i['refId']==sid]
        def decide(r,op='approve',user=mgr,password='Lab@1234'):
            return act(op,user,password=password,requestId=r['pending']['id'])
        params=dict(quantity=250,unit='mL',location='冷库-A02')
        check('E1 拒绝零期限',act('request',days=0,**params).get('http')==400)
        r=act('request',days=3,**params)
        check('E2 留样进入审批',r.get('phase')=='pending',r)
        check('E3 主管待办排除申请人','留样待审批' in inbox(mgr) and '留样待审批' not in inbox(admin))
        check('E4 申请中暂不能销毁',dispose().get('http')==400)
        check('E5 本人不得审批',decide(r,user=admin,password='Admin@123').get('http')==403)
        check('E6 无权审批',decide(r,user=staff).get('http')==403)
        check('E7 密码错误',decide(r,password='wrong').get('http')==400)
        active=decide(r)
        check('E8 三天后到期',active.get('remaining')==3 and active['phase']=='soon',active)
        check('E9 临期提醒','留样即将到期' in inbox(admin))
        check('E10 不能重复审批',decide(r).get('http')==409)
        check('E11 禁止改库位',call(admin,'PATCH',path,dict(location='B')).get('http')==400)
        check('E12 禁止快捷领用',call(admin,'POST',path+'/status',dict(status='outbound')).get('http')==400)
        check('E13 留样期内禁止销毁',dispose().get('http')==400)
        ext=act('extend',version=active['version'],days=10)
        rejected=decide(ext,'reject')
        check('E14 延期驳回不改原期限',rejected.get('until')==active['until'])
        check('E15 拒绝过期版本',act('extend',version=active['version'],days=2).get('http')==409)
        longer=decide(act('extend',version=rejected['version'],days=10))
        check('E16 从原期限追加天数',longer.get('remaining')==13 and longer['phase']=='active',longer)
        check('E17 取消临期提醒','留样即将到期' not in inbox(admin))
        # Only the regression runner's temporary database is used for this time boundary.
        dbpath=os.environ['SSAI_DB_PATH']
        assert os.path.basename(os.path.dirname(dbpath)).startswith('lims-test-')
        today=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date().isoformat()
        with sqlite3.connect(dbpath) as db:
            db.execute("UPDATE lims_sample SET retention_json=json_set(retention_json,'$.until',?) WHERE id=?",(today,sid))
        check('E18 到期生成处理待办','留样到期待处理' in inbox(admin))
        check('E19 看板统计到期',call(admin,'GET','/admin/lims/dashboard')['kpi']['retentionDue']>=1)
        ext=act('extend',version=longer['version'],days=5)
        check('E20 到期申请延期后仍锁定',dispose().get('http')==400)
        decide(ext,'reject')
        doc=dispose()
        check('E21 到期仍需独立销毁审批',doc.get('status')=='pending',doc)
        check('E22 待销毁不得再延期',act('extend',days=2).get('http')==400)
        call(mgr,'POST','/admin/lims/samples/docs/'+doc['id']+'/decide',dict(verdict='approve',password='Lab@1234'))
        detail=call(admin,'GET',path)
        check('E23 销毁关闭留样',detail['sample']['retention']['phase']=='closed' and '留样到期待处理' not in inbox(admin))
        check('E24 历史包含留样与延期',{'retention.request','retention.extend','retention.approve','retention.reject'} <= {e['action'] for e in detail['events']})
    print(f'\n{PASS} passed, {FAIL} failed')
    sys.exit(1 if FAIL else 0)


if __name__ == '__main__':
    main()
