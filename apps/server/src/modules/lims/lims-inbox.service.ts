import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';
import { REPORT_STEPS } from './lims.service';

const TENANT = process.env.SSAI_TENANT_ID?.trim() || 'local-bjgd';
type Viewer = {id: string; account: string; role: string; perms: string[]};
type Kind = 'equipment' | 'stock' | 'alarm' | 'report' | 'curve' | 'qc' | 'retest' | 'retention' | 'delivery' | 'certificate' | 'batch';
export interface Item {
  id: string; kind: Kind; refId: string; title: string; body: string; link: string;
  urgent: boolean; createdAt: string; readAt: string | null;
}

@Injectable()
export class LimsInboxService implements OnModuleInit {
  constructor(private readonly db: DatabaseService) {}

  onModuleInit() {
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_lims_use_event ON lims_reagent_use(tenant_id,reagent_id);
      CREATE TABLE IF NOT EXISTS lims_inbox_read (
      tenant_id TEXT NOT NULL, user_id TEXT NOT NULL, item TEXT NOT NULL, read_at TEXT NOT NULL,
      PRIMARY KEY(tenant_id,user_id,item)
    )`);
  }

  // 业务表决定是否仍待处理。回执只属于当前账号，阶段变化后以新事件重新提示。
  list(user: Viewer) {
    const can = (perm: string) => user.role === 'admin' || user.perms.includes(perm);
    const localNow = Date.now() + 8 * 3600000;
    const today = new Date(localNow).toISOString().slice(0,10);
    const soon = new Date(localNow + 30 * 86400000).toISOString().slice(0,10);
    const receipts = this.db.all<{item:string; at:string}>(
      'SELECT item,read_at AS at FROM lims_inbox_read WHERE tenant_id=? AND user_id=?', TENANT,user.id);
    const read = new Map(receipts.map(x=>[x.item,x.at]));
    const rows: Item[] = [];
    function add(kind: Kind, refId: string, event: string, title: string, body: string, page: string, at: string, urgent = false) {
      const id = [kind,refId,event].join(':');
      rows.push({id,kind,refId,title,body,urgent,createdAt:at,readAt:read.get(id) ?? null,
        link:'/admin/lims/'+page+(kind==='retention'?'?sample=':'?focus=')+encodeURIComponent(refId)+(kind==='retest'?'&mode=retest':kind==='certificate'?'&kind=certs':'')});
    }

    if (can('lims:resource') && can('lims:resource:update')) {
      for (const c of this.db.all<any>(`SELECT id,name,cert_no,expire_date,updated_at,status FROM lims_staff_cert
        WHERE tenant_id=? AND status<>'停用' AND (expire_date<=? OR status='过期')`,TENANT,soon)) {
        const expired=c.status==='过期' || !c.expire_date || c.expire_date<today;
        add('certificate',c.id,c.expire_date+(expired?'expired':'soon'),expired?'人员资质已过期':'人员资质即将到期',
          [c.name,c.cert_no,c.expire_date].join(' · '),'resources',c.updated_at,expired);
      }
      for (const b of this.db.all<any>(`SELECT b.*,r.name FROM lims_reagent_batch b JOIN lims_reagent r ON r.tenant_id=b.tenant_id AND r.id=b.reagent_id
        WHERE b.tenant_id=? AND b.status='in_stock' AND b.qty_left>0 AND b.expire_at<=? AND r.status='启用'`,TENANT,soon)) {
        const expired=b.expire_at<today;
        add('batch',b.reagent_id,b.id+b.expire_at+(expired?'expired':'soon'),expired?'试剂耗材已过期':'试剂耗材即将到期',
          [b.name,b.batch_no,b.expire_at].join(' · '),'reagents',b.updated_at,expired);
      }
      const equipment = this.db.all<any>(`SELECT id,code,name,calibrate_due,verify_due,updated_at FROM lims_equipment
        WHERE tenant_id=? AND status IN ('在用','维修') AND
        (calibrate_due IS NULL OR calibrate_due<=? OR verify_due<=?)`, TENANT,soon,soon);
      for (const eq of equipment) {
        for (const [label,deadline] of [['校准',eq.calibrate_due],['期间核查',eq.verify_due]]) {
          if ((!deadline && label==='期间核查') || deadline>soon) continue;
          const level = !deadline ? '缺少有效期' : deadline<today ? '已逾期' : deadline===today ? '今日到期' : '即将到期';
          add('equipment',eq.id,label+deadline+level,label+level,
            [eq.code,eq.name,deadline].filter(Boolean).join(' · '),'resources',eq.updated_at,!deadline || deadline<=today);
        }
      }
      const goods = this.db.all<any>(`SELECT r.id,r.name,r.unit,r.min_stock,r.updated_at,
        ROUND(COALESCE(SUM(b.qty_left),0),3) AS stock, MAX(b.updated_at) AS latest,
        (SELECT u.id FROM lims_reagent_use u WHERE u.tenant_id=r.tenant_id AND u.reagent_id=r.id
         ORDER BY u.rowid DESC LIMIT 1) AS last_use
        FROM lims_reagent r LEFT JOIN lims_reagent_batch b ON b.reagent_id=r.id AND b.tenant_id=r.tenant_id
        AND b.status='in_stock' AND (b.expire_at IS NULL OR b.expire_at>=?)
        WHERE r.tenant_id=? AND r.status='启用' AND r.min_stock>0
        GROUP BY r.id HAVING ROUND(COALESCE(SUM(b.qty_left),0),3)<=r.min_stock`,today,TENANT);
      for (const g of goods) {
        const at = g.latest && g.latest>g.updated_at ? g.latest : g.updated_at;
        add('stock',g.id,[g.stock,g.min_stock,at,g.last_use].join(':'),g.stock===0?'可用库存已耗尽':'库存达到预警线',
          g.name+' · 可用 '+g.stock+' / 安全库存 '+g.min_stock+' '+g.unit,'reagents',at,g.stock===0);
      }
    }
    if (can('lims:env')) {
      const alarms = this.db.all<any>(`SELECT r.id,r.reasons,r.recorded_at,p.name,o.id AS op,o.action,o.actor,o.created_at
        FROM lims_env_reading r JOIN lims_env_point p ON p.id=r.point_id AND p.tenant_id=r.tenant_id
        LEFT JOIN lims_operation o ON o.rowid=(SELECT z.rowid FROM lims_operation z
          WHERE z.tenant_id=r.tenant_id AND z.kind='alarms' AND z.target=r.id ORDER BY z.rowid DESC LIMIT 1)
        WHERE r.tenant_id=? AND r.verdict='fail' AND COALESCE(o.action,'')<>'close'`,TENANT);
      for (const a of alarms) {
        const review = a.action==='correct';
        if (review && (!can('lims:env:config') || user.account===a.actor)) continue;
        add('alarm',a.id,a.op || 'open',review?'环境整改待复核':a.action==='reject'?'环境整改已退回':'环境超标待整改',
          a.name+' · '+(a.reasons || '超标'),'quality',a.created_at || a.recorded_at,true);
      }
    }
    if (can('lims:sample:move') || can('lims:sample:dispose:decide')) {
      const soonDate=new Date(localNow+7*86400000).toISOString().slice(0,10);
      for (const s of this.db.all<any>("SELECT id,code,retention_json FROM lims_sample WHERE tenant_id=? AND retention_json IS NOT NULL AND status IN ('stored','completed') AND dispose_doc_id IS NULL",TENANT)) {
        const r=JSON.parse(s.retention_json);
        if (r.pending) {
          if (can('lims:sample:dispose:decide') && r.pending.applicantId!==user.id)
            add('retention',s.id,r.pending.id,r.until?'留样延期待审批':'留样待审批',s.code+' · '+r.pending.days+' 天','samples',r.pending.at);
        } else if (r.until && r.until<=soonDate && can('lims:sample:move')) {
          const due=r.until<=today;
          add('retention',s.id,r.version+(due?'-due':'-soon'),due?'留样到期待处理':'留样即将到期',
            [s.code,r.location,r.until].join(' · '),'samples',r.decision.at,due);
        }
      }
    }
    if (can('lims:task')) {
      const flagged = this.db.all<any>(`SELECT t.id,t.retest_json,t.analyst_id,t.updated_at,s.code,i.name,t.result
        FROM lims_task t JOIN lims_sample s ON s.id=t.sample_id JOIN lims_item i ON i.id=t.item_id
        WHERE t.tenant_id=? AND t.status='approved' AND t.judge='fail'
        AND NOT EXISTS(SELECT 1 FROM lims_report r WHERE r.entrust_id=t.entrust_id AND r.status<>'void')`,TENANT);
      for (const t of flagged) {
        const r = t.retest_json ? JSON.parse(t.retest_json) : null;
        const title = !r && can('lims:task:enter') ? '超标待评估'
          : r?.status==='requested' && can('lims:task:review') && r.request.actorId!==user.id ? '复检申请待审批'
          : r?.status==='assigned' && can('lims:task:enter') ? '复检待测定'
          : r?.status==='measured' && can('lims:task:approve') && ![r.measurement.actorId,t.analyst_id].includes(user.id) ? '复检结果待确认' : '';
        if (title) add('retest',t.id,(r?.id || '')+title,title,[t.code,t.name,t.result].join(' · '),'tasks',t.updated_at,true);
      }
      const exceptions = this.db.all<any>(`SELECT q.*,s.code,i.name FROM lims_qc_current q
        JOIN lims_task t ON t.id=q.task_id JOIN lims_sample s ON s.id=t.sample_id JOIN lims_item i ON i.id=q.item_id
        WHERE q.tenant_id=? AND (q.verdict='fail' OR q.review_state IN ('pending','returned'))`, TENANT);
      for (const q of exceptions) {
        const pending = q.review_state === 'pending';
        if (pending ? !can('lims:task:review') || q.author_id === user.id : !can('lims:task:enter')) continue;
        add('qc',q.task_id,q.id+'-'+(q.review_state || 'fail'),pending?'质控复测待复核':'质控异常待复测',
          [q.code,q.name,q.review_note || q.reason].join(' · '),'tasks',q.reviewed_at || q.created_at,true);
      }
    }
    if (can('lims:curve') && can('lims:curve:manage')) {
      const pending = this.db.all<any>("SELECT * FROM lims_curve WHERE tenant_id=? AND status='pending'", TENANT);
      for (const c of pending) {
        if ([c.created_by,c.edited_by,c.submitted_by].includes(user.account)) continue;
        add('curve',c.id,c.review_id,'标准曲线待审核',c.code+' · '+c.name,'curves',c.submitted_at);
      }
    }
    if (can('lims:report') && can('lims:report:create')) {
      for (const r of this.db.all<any>("SELECT id,no,client,issued_at,delivery_json FROM lims_report WHERE tenant_id=? AND status='approved' AND json_extract(delivery_json,'$.receivedAt') IS NULL",TENANT)) {
        const d=JSON.parse(r.delivery_json || '{}');
        const expired=d.expiresAt && d.expiresAt<=Date.now();
        add('delivery',r.id,(d.version||'open')+(expired?'-expired':''),expired?'领取链接已过期':d.expiresAt?'报告待签收':'报告待交付',
          r.no+' · '+r.client,'reports',d.createdAt||r.issued_at,!!expired);
      }
    }
    if (can('lims:report')) {
      const reports = this.db.all<any>(`SELECT r.id,r.no,r.title,r.status,r.updated_at,
        (SELECT signer_id FROM lims_sign WHERE target_type='report' AND tenant_id=r.tenant_id AND target_id=r.id
         ORDER BY signed_at DESC,rowid DESC LIMIT 1) AS signer FROM lims_report r
         WHERE tenant_id=? AND status IN ('draft','checked','reviewed')`,TENANT);
      for (const r of reports) {
        const step = REPORT_STEPS.find(s=>s.from===r.status);
        if (!step || !can(step.perm) || user.id===r.signer) continue;
        add('report',r.id,step.step,'报告待'+step.label,r.no+' · '+r.title,'reports',r.updated_at);
      }
    }
    rows.sort((a,b)=>Number(!!a.readAt)-Number(!!b.readAt) || Number(b.urgent)-Number(a.urgent) ||
      b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    return {rows,summary:{total:rows.length,unread:rows.filter(x=>!x.readAt).length}};
  }

  mark(user: Viewer, ids: unknown) {
    if (!Array.isArray(ids) || !ids.every(id=>typeof id==='string')) throw new BadRequestException('请指定已读记录');
    const wanted = new Set(ids);
    const now = new Date().toISOString();
    return this.db.transaction(()=>{
      const {rows} = this.list(user);
      let count = 0;
      for (const row of rows) {
        if (row.readAt || !wanted.has(row.id)) continue;
        this.db.run('INSERT OR IGNORE INTO lims_inbox_read VALUES (?,?,?,?)',TENANT,user.id,row.id,now);
        count++;
      }
      return {count};
    });
  }
}
