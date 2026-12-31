import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { DatabaseService } from '../data-platform/db/database.service';

/** role_ids 兼容两种存法：JSON 数组或逗号分隔的裸串 */
function parseIds(raw: unknown): string[] {
  const s = String(raw ?? '').trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try { return (JSON.parse(s) as string[]).map((x) => String(x)); } catch { return []; }
  }
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

/**
 * 站内通知（admin_notice）
 *
 * 为什么不直接"发邮件/发企微"：私有化部署现场经常没有外网 SMTP，也没有企微应用权限。
 * 先把"该谁处理"这件事在系统内闭环——消息落库、顶栏有角标、点开能跳到单据，
 * 外部渠道以后接成一个 sender 就行，不用改业务代码。
 *
 * 寻址分两种，都落到具体账号：
 *  - 按人：审批结果通知提交人；
 *  - 按权限项：审批待办通知"所有持有这一级权限的账号"（多个人同时持有就都发，谁先签都一样）。
 */

const TENANT = 'local-bjgd';

const DDL = `
CREATE TABLE IF NOT EXISTS admin_notice (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  account TEXT NOT NULL,                    -- 收件账号（account，不是姓名，改名不影响）
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,                                -- 前端 hash 路由，点一下就能跳到单据
  ref_type TEXT,
  ref_id TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_notice_box
  ON admin_notice(tenant_id, account, read_at, created_at);
`;

export interface NoticeRow {
  id: string;
  title: string;
  body: string;
  link: string | null;
  refType: string | null;
  refId: string | null;
  readAt: string | null;
  createdAt: string;
  unread: boolean;
}

@Injectable()
export class AdminNoticeService {
  private readonly log = new Logger(AdminNoticeService.name);
  private ready = false;

  constructor(private readonly db: DatabaseService) {}

  private ensure(): void {
    if (this.ready) return;
    this.db.exec(DDL);
    this.ready = true;
  }

  private newId(): string {
    return `NT${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString('hex').toUpperCase()}`;
  }

  /** 这个账号有没有这个权限项（管理员直通） */
  hasPerm(account: string, perm: string): boolean {
    this.ensure();
    const u = this.db.get<any>('SELECT id, role_ids FROM admin_user WHERE account = ? AND status = ?', account, 'enabled');
    if (!u) return false;
    // admin_user.role_ids 在库里存在两种写法：'r-admin'（老数据）和 '["r-hr","r-gm"]'
    const roleIds: string[] = parseIds(u.role_ids);
    if (roleIds.includes('r-admin')) return true;
    for (const rid of roleIds) {
      const role = this.db.get<any>("SELECT perms FROM admin_role WHERE id = ? AND status = 'enabled'", rid);
      if (!role) continue;
      const perms: string[] = (() => {
        try { return JSON.parse(role.perms ?? '[]'); } catch { return []; }
      })();
      if (perms.includes(perm)) return true;
    }
    return false;
  }

  /** 按权限项找收件人：谁持有这一级权限，谁就收到待办 */
  accountsByPerm(perm: string): string[] {
    this.ensure();
    const users = this.db.all<any>("SELECT account, role_ids FROM admin_user WHERE status = 'enabled'");
    return users
      .filter((u) => this.hasPerm(u.account, perm))
      .map((u) => u.account);
  }

  /** token 里没带 account 时按用户 id 回查（老 token 兼容） */
  accountById(id: string): string {
    const u = this.db.get<{ account: string }>('SELECT account FROM admin_user WHERE id = ?', id);
    return u?.account ?? '';
  }

  /** 按姓名找账号：审批单里记的是"谁提的"（姓名），通知要落到 account */
  accountsByName(name: string): string[] {
    this.ensure();
    return this.db.all<any>('SELECT account FROM admin_user WHERE name = ?', name).map((u) => u.account);
  }

  /** 收件账号存在性：提交人可能已被停用，发不出去不该让业务失败 */
  accountExists(account: string): boolean {
    this.ensure();
    return !!this.db.get('SELECT 1 FROM admin_user WHERE account = ?', account);
  }

  push(input: {
    account: string;
    title: string;
    body?: string;
    link?: string;
    refType?: string;
    refId?: string;
  }): number {
    this.ensure();
    const account = String(input.account ?? '').trim();
    if (!account) return 0;
    this.db.run(
      `INSERT INTO admin_notice (id, tenant_id, account, title, body, link, ref_type, ref_id, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      this.newId(), TENANT, account, input.title.slice(0, 120), (input.body ?? '').slice(0, 400),
      input.link ?? null, input.refType ?? null, input.refId ?? null, new Date().toISOString(),
    );
    return 1;
  }

  /** 扇出：多个账号各收一份，重复账号自动去重 */
  pushMany(accounts: string[], input: { title: string; body?: string; link?: string; refType?: string; refId?: string }): number {
    const uniq = [...new Set(accounts.filter(Boolean))];
    for (const a of uniq) this.push({ ...input, account: a });
    return uniq.length;
  }

  list(account: string, unreadOnly = false, limit = 20): NoticeRow[] {
    this.ensure();
    const lim = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const rows = unreadOnly
      ? this.db.all<any>(
        'SELECT * FROM admin_notice WHERE tenant_id = ? AND account = ? AND read_at IS NULL ORDER BY created_at DESC LIMIT ?',
        TENANT, account, lim,
      )
      : this.db.all<any>(
        'SELECT * FROM admin_notice WHERE tenant_id = ? AND account = ? ORDER BY created_at DESC LIMIT ?',
        TENANT, account, lim,
      );
    return rows.map((r) => ({
      id: r.id,
      title: r.title ?? '',
      body: r.body ?? '',
      link: r.link ?? null,
      refType: r.ref_type ?? null,
      refId: r.ref_id ?? null,
      readAt: r.read_at ?? null,
      createdAt: r.created_at ?? '',
      unread: !r.read_at,
    }));
  }

  summary(account: string): { unread: number; total: number } {
    this.ensure();
    const unread = Number(this.db.get<{ c: number }>(
      'SELECT COUNT(*) AS c FROM admin_notice WHERE tenant_id = ? AND account = ? AND read_at IS NULL', TENANT, account,
    )?.c ?? 0);
    const total = Number(this.db.get<{ c: number }>(
      'SELECT COUNT(*) AS c FROM admin_notice WHERE tenant_id = ? AND account = ?', TENANT, account,
    )?.c ?? 0);
    return { unread, total };
  }

  /** 已读：只允许读自己的消息（别人的 id 传进来也不会被改） */
  /** 单据被撤销/已处理：把这条单据还挂着的未读待办收掉，避免审批中心点进去发现单子早没了 */
  dismissByRef(refId: string): number {
    this.ensure();
    const r = this.db.run(
      `UPDATE admin_notice SET read_at = datetime('now', '+8 hours')
       WHERE ref_id = ? AND read_at IS NULL`, refId,
    );
    return Number((r as any)?.changes ?? 0);
  }

  markRead(account: string, id: string): { ok: boolean } {
    this.ensure();
    this.db.run(
      'UPDATE admin_notice SET read_at = ? WHERE tenant_id = ? AND account = ? AND id = ? AND read_at IS NULL',
      new Date().toISOString(), TENANT, account, id,
    );
    return { ok: true };
  }

  markAllRead(account: string): { ok: boolean; changed: number } {
    this.ensure();
    const before = this.summary(account).unread;
    this.db.run(
      'UPDATE admin_notice SET read_at = ? WHERE tenant_id = ? AND account = ? AND read_at IS NULL',
      new Date().toISOString(), TENANT, account,
    );
    return { ok: true, changed: before };
  }
}
