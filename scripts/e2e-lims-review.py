import json, urllib.request, urllib.error, sys

import os
BASE = os.environ.get('SSAI_BASE', 'http://localhost:3000/api')

def call(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header('Content-Type', 'application/json')
    if token: req.add_header('Cookie', f'ssai_sess={token}')
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b'null')
        except Exception: return e.code, None

def login(acc, pwd):
    st, r = call('POST', '/auth/login', {'account': acc, 'password': pwd})
    assert st == 200, (st, r)
    return r['data']['token']

admin = login('admin', 'Admin@123')
mgr = login('lab03', 'Lab@1234')
lab = login('lab01', 'Lab@1234')

def msg(r):
    return (r or {}).get('message') if isinstance(r, dict) else str(r)

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS ' if cond else 'FAIL ') + name + ('  ' + detail if detail else ''))

# ── A. 评审通过路径 ─────────────────────────────
st, r = call('POST', '/admin/lims/entrusts', {'client': '评审自检客户', 'bizType': 'sample', 'categoryId': 'cat-water',
            'sampleCount': 1, 'itemIds': ['item-cod'], 'dueAt': '2027-01-20', 'amount': 9800}, admin)
check('A1 新建委托默认待评审', st in (200, 201) and r.get('reviewStatus') == 'pending', f'{st} {r.get("reviewStatus") if isinstance(r, dict) else r}')
eid = r['id'] if isinstance(r, dict) else r
st, d = call('GET', f'/admin/lims/entrusts/{eid}', token=admin)
check('A2 详情暴露 reviewStatus', d.get('entrust', {}).get('reviewStatus') == 'pending', str(d.get('entrust', {}).get('reviewStatus')))

st, r = call('POST', f'/admin/lims/entrusts/{eid}/review/submit', {'note': '客户资料齐全'}, admin)
check('A3 提交评审→reviewing', st == 201 and r.get('reviewStatus') == 'reviewing', f'{st} {r}')
st, r = call('POST', f'/admin/lims/entrusts/{eid}/review/submit', {}, admin)
check('A4 重复提交被拒', st == 400 and '评审中' in msg(r), f'{st} {msg(r)}')

st, r = call('POST', f'/admin/lims/entrusts/{eid}/review/decide', {'verdict': 'approve', 'password': 'Admin@123'}, admin)
check('A5 提交人自审被拒(四眼)', st == 403 and '四眼' in msg(r), f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid}/review/decide', {'verdict': 'approve', 'password': 'wrong'}, mgr)
check('A6 主管错密码被拒', st == 400 and '密码' in msg(r), f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid}/review/decide', {'verdict': 'approve', 'password': 'Lab@1234'}, lab)
check('A7 普通检测员无审批权', st == 403, f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid}/review/decide', {'verdict': 'approve', 'password': 'Lab@1234', 'opinion': '同意受理'}, mgr)
check('A8 主管通过→approved', st == 201 and r.get('reviewStatus') == 'approved' and r.get('hash'), f'{st} {r}')

st, tl = call('GET', f'/admin/lims/entrusts/{eid}/review', token=admin)
check('A9 时间线 submit+approve', tl.get('reviewStatus') == 'approved' and [t['verdict'] for t in tl['timeline']] == ['submit', 'approve'] and tl['timeline'][1]['hash'], str([t['verdict'] for t in tl.get('timeline', [])]))

# ── B. 锁字段 + 变更申请 ───────────────────────
st, r = call('PATCH', f'/admin/lims/entrusts/{eid}', {'amount': 12345}, admin)
check('B1 评审后直接改金额被锁', st == 400 and '变更申请' in msg(r), f'{st} {msg(r)}')
st, r = call('PATCH', f'/admin/lims/entrusts/{eid}', {'note': '备注仍可直接改'}, admin)
check('B2 非锁定字段(备注)可直接改', st == 200, f'{st} {msg(r)}')
cur = float(call('GET', f'/admin/lims/entrusts/{eid}', token=admin)[1]['entrust']['amount'] or 0)
nxt = cur + 3000
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes', {'amount': cur, 'reason': '没变化'}, admin)
check('B3 无变化申请被拒', st == 400, f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes', {'amount': nxt}, admin)
check('B4 缺原因被拒', st == 400 and '原因' in msg(r), f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes', {'amount': nxt, 'reason': '客户追加检测项目'}, admin)
check('B5 发起变更→pending', st == 201 and r.get('changeStatus') == 'pending' and float(r['changes']['diff'][0]['from'] or 0) == cur, f'{st} {r}')
cid = r['id']
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes', {'amount': 1, 'reason': '重复'}, admin)
check('B6 已有待审批时再申请被拒', st == 400, f'{st} {msg(r)}')
st, d = call('GET', f'/admin/lims/entrusts/{eid}', token=admin)
check('B7 审批前主表金额未变', float(d['entrust']['amount'] or 0) == cur, str(d['entrust']['amount']))
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes/{cid}/decide', {'verdict': 'approve', 'password': 'Admin@123'}, admin)
check('B8 申请人自审被拒(四眼)', st == 403, f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes/{cid}/decide', {'verdict': 'approve', 'password': 'Lab@1234', 'opinion': '同意'}, mgr)
check('B9 主管批准变更', st == 201 and r.get('verdict') == 'approve', f'{st} {r}')
st, d = call('GET', f'/admin/lims/entrusts/{eid}', token=admin)
check('B10 批准后金额写回新值', float(d['entrust']['amount'] or 0) == nxt and d['entrust']['changeStatus'] == 'none', f"{d['entrust']['amount']} {d['entrust']['changeStatus']}")

# 驳回 + 撤回
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes', {'amount': nxt + 2000, 'reason': '再调'}, mgr)
cid2 = r['id']
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes/{cid2}/decide', {'verdict': 'reject', 'password': 'Admin@123'}, admin)
check('B11 驳回需意见', st == 400, f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes/{cid2}/decide', {'verdict': 'reject', 'password': 'Admin@123', 'opinion': '无依据'}, admin)
check('B12 驳回变更', st == 201 and r.get('verdict') == 'reject', f'{st} {msg(r)}')
st, d = call('GET', f'/admin/lims/entrusts/{eid}', token=admin)
check('B13 驳回后金额仍为已批值', float(d['entrust']['amount'] or 0) == nxt, str(d['entrust']['amount']))
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes', {'amount': nxt + 2000, 'reason': '第三次'}, admin)
cid3 = r['id']
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes/{cid3}/withdraw', {}, mgr)
check('B14 他人撤回被拒', st == 403, f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid}/changes/{cid3}/withdraw', {}, admin)
check('B15 本人撤回', st == 201 and r.get('verdict') == 'withdraw', f'{st} {msg(r)}')
st, tl = call('GET', f'/admin/lims/entrusts/{eid}/review', token=admin)
kinds = [(t['kind'], t['verdict']) for t in tl['timeline']]
check('B16 时间线完整', kinds == [('review', 'submit'), ('review', 'approve'), ('change', 'approve'), ('change', 'reject'), ('change', 'withdraw')], str(kinds))

# ── C. 评审驳回 + 采样拦截 ─────────────────────
st, r = call('POST', '/admin/lims/entrusts', {'client': '采样评审自检', 'bizType': 'sampling', 'categoryId': 'cat-air',
            'sampleCount': 2, 'itemIds': ['item-benzene'], 'dueAt': '2027-01-22'}, admin)
eid2 = r['id']
st, r = call('POST', '/admin/lims/sampling/plans', {'entrustId': eid2, 'planDate': '2027-03-18', 'leaderId': 'u-lab03', 'pointIds': ['sp-bj-01']}, admin)
check('C1 未评审委托建采样计划被拦', st == 400 and '评审' in msg(r), f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid2}/review/submit', {}, admin)
st, r = call('POST', f'/admin/lims/entrusts/{eid2}/review/decide', {'verdict': 'reject', 'password': 'Lab@1234'}, mgr)
check('C2 驳回需意见', st == 400, f'{st} {msg(r)}')
st, r = call('POST', f'/admin/lims/entrusts/{eid2}/review/decide', {'verdict': 'reject', 'password': 'Lab@1234', 'opinion': '采样点不明确'}, mgr)
check('C3 驳回→pending 带原因', st == 201 and r.get('reviewStatus') == 'pending', f'{st} {r}')
st, tl = call('GET', f'/admin/lims/entrusts/{eid2}/review', token=admin)
check('C4 驳回原因可见', tl.get('rejectReason') == '采样点不明确', str(tl.get('rejectReason')))
st, r = call('POST', f'/admin/lims/entrusts/{eid2}/review/submit', {}, admin)
st, r = call('POST', f'/admin/lims/entrusts/{eid2}/review/decide', {'verdict': 'approve', 'password': 'Lab@1234'}, mgr)
st, r = call('POST', '/admin/lims/sampling/plans', {'entrustId': eid2, 'planDate': '2027-03-18', 'leaderId': 'u-lab03', 'pointIds': ['sp-bj-01']}, admin)
check('C5 评审通过后可建采样计划', st == 201, f'{st} {msg(r)}')
st, tl = call('GET', f'/admin/lims/entrusts/{eid2}/review', token=admin)
check('C6 第二轮 round=2', [t['round'] for t in tl['timeline']] == [1, 1, 2, 2], str([t['round'] for t in tl['timeline']]))

# ── D. 历史兼容 ────────────────────────────────
st, r = call('GET', '/admin/lims/entrusts?limit=50', token=admin)
old = [x for x in r['rows'] if x['no'] == 'WT202612280001'][0]
check('D1 历史委托视为 approved', old['reviewStatus'] == 'approved', str(old.get('reviewStatus')))

fails = [x for x in results if not x[1]]
print(f'\n== {len(results)-len(fails)}/{len(results)} passed ==')
print('IDS', eid, eid2)
sys.exit(1 if fails else 0)
