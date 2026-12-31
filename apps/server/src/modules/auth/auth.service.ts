import { Injectable, Logger } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { AdminService } from '../admin/admin.service';

/**
 * 会话角色：
 *  - admin   管理端登录（账号密码校验 admin_user，scrypt），全部权限
 *  - hr      HR 专员：能进后台的 HR 域，不能审批编制变更
 *  - inner   大屏 iframe 透传的内嵌会话（只读）
 *  - doctor  医生端工作台
 *  - patient 患者端 H5
 */
export type Role = 'admin' | 'hr' | 'deptmgr' | 'gm' | 'lab' | 'operator' | 'inner' | 'doctor' | 'patient';

export interface SessionUser {
  sub: string;
  /** 登录账号：通知、审计要按账号找人，老 token 没有这个字段，读取时按 sub 回查 */
  account?: string;
  name: string;
  role: Role;
  perms: string[];
  exp: number;
  sid?: string;
  /** 行级数据范围：未带即 all，兼容老 token */
  dataScope?: 'all' | 'dept';
  deptId?: string;
  deptName?: string;
}

export interface LoginResult {
  token: string;
  user: {
    id: string; account: string; name: string; role: Role; perms: string[];
    dataScope?: 'all' | 'dept'; deptId?: string; deptName?: string;
  };
}

/**
 * 会话签名：
 *  token = base64url(payload) + "." + hmacSHA256(payload, secret)
 *  secret 优先取 SSAI_AUTH_SECRET，否则落到 .data/auth.secret（首次启动生成，权限 600）。
 *  没有引入 JWT 依赖，避免为一行签名多装一个包；校验用 timingSafeEqual。
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger('AuthService');
  private readonly secret: string;
  private readonly ttlSec = Number(process.env.SSAI_AUTH_TTL ?? 8 * 3600);
  /** demo：允许免密换取 patient/doctor/inner 会话（本地演示与截图用）；strict：必须配对应的 token */
  readonly mode: 'demo' | 'strict' = (process.env.SSAI_AUTH_MODE as 'demo' | 'strict') ?? 'demo';

  constructor(private readonly admin: AdminService) {
    const fromEnv = process.env.SSAI_AUTH_SECRET;
    if (fromEnv && fromEnv.length >= 16) {
      this.secret = fromEnv;
    } else {
      const file = join(process.env.SSAI_DATA_DIR ?? join(process.cwd(), '.data'), 'auth.secret');
      if (existsSync(file)) {
        this.secret = readFileSync(file, 'utf8').trim();
      } else {
        mkdirSync(dirname(file), { recursive: true });
        this.secret = randomBytes(32).toString('hex');
        writeFileSync(file, this.secret, { mode: 0o600 });
        this.logger.warn(`SSAI_AUTH_SECRET 未配置，已生成 ${file}（生产环境请用环境变量下发）`);
      }
    }
  }

  /** 账号密码登录：只认真实 admin_user 表，失败不区分"账号不存在/密码错误"，避免枚举 */
  login(account: string, password: string): LoginResult | null {
    const u = this.admin.verifyCredentials(account, password);
    if (!u) return null;
    const sid = this.admin.startSession(u.id, Math.floor(Date.now() / 1000) + this.ttlSec);
    const token = this.sign({ sid, sub: u.id, account: u.account, name: u.name, role: u.role, perms: u.perms, dataScope: u.dataScope, deptId: u.deptId, deptName: u.deptName });
    return {
      token,
      user: { id: u.id, account: u.account, name: u.name, role: u.role, perms: u.perms, dataScope: u.dataScope, deptId: u.deptId, deptName: u.deptName },
    };
  }

  /** 内嵌会话：strict 模式下必须与 SSAI_INNER_TOKEN 一致 */
  inner(raw?: string): LoginResult | null {
    const expected = process.env.SSAI_INNER_TOKEN;
    if (this.mode === 'strict') {
      if (!expected || raw !== expected) return null;
    }
    const name = raw && raw.length <= 40 ? raw : 'inner-screen';
    const token = this.sign({ sub: `inner:${name}`, name, role: 'inner', perms: [] });
    return { token, user: { id: `inner:${name}`, account: name, name, role: 'inner', perms: [] } };
  }

  /** 医生端会话：strict 模式下必须与 SSAI_DOCTOR_TOKEN 一致 */
  doctor(raw?: string): LoginResult | null {
    const expected = process.env.SSAI_DOCTOR_TOKEN;
    if (this.mode === 'strict') {
      if (!expected || raw !== expected) return null;
    }
    const name = raw && raw.length <= 40 ? raw : '张建军';
    const token = this.sign({ sub: `doctor:${name}`, name, role: 'doctor', perms: ['medical:write'] });
    return { token, user: { id: `doctor:${name}`, account: name, name, role: 'doctor', perms: ['medical:write'] } };
  }

  /** 患者端会话：strict 模式下必须与 SSAI_PATIENT_TOKEN 一致 */
  patient(raw?: string): LoginResult | null {
    const expected = process.env.SSAI_PATIENT_TOKEN;
    if (this.mode === 'strict') {
      if (!expected || raw !== expected) return null;
    }
    const token = this.sign({ sub: 'patient:demo', name: '李*明', role: 'patient', perms: [] });
    return { token, user: { id: 'patient:demo', account: 'patient', name: '李*明', role: 'patient', perms: [] } };
  }

  sign(payload: Omit<SessionUser, 'exp'>): string {
    const full: SessionUser = { ...payload, exp: Math.floor(Date.now() / 1000) + this.ttlSec };
    const body = Buffer.from(JSON.stringify(full)).toString('base64url');
    const mac = createHmac('sha256', this.secret).update(body).digest('base64url');
    return `${body}.${mac}`;
  }

  verify(token?: string): SessionUser | null {
    if (!token || !token.includes('.')) return null;
    const [body, mac] = token.split('.');
    const expect = createHmac('sha256', this.secret).update(body).digest('base64url');
    const a = Buffer.from(mac ?? '');
    const b = Buffer.from(expect);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      const user = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionUser;
      if (!user?.exp || user.exp < Math.floor(Date.now() / 1000)) return null;
      if (!['admin', 'hr', 'deptmgr', 'gm', 'lab', 'operator', 'inner', 'doctor', 'patient'].includes(user.role)) return null;
      if (['inner', 'doctor', 'patient'].includes(user.role)) return user;
      const current = user.sid && this.admin.sessionUser(user.sub, user.sid);
      if (!current) return null;
      return { ...user, ...current };
    } catch {
      return null;
    }
  }

  /** 从请求里取会话：Authorization → cookie → query（iframe 首跳可用 ?innerToken=） */
  fromRequest(req: {
    headers: Record<string, any>;
    query?: Record<string, any>;
  }): SessionUser | null {
    const auth = String(req.headers?.authorization ?? '');
    const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
    const cookie = this.cookieOf(req.headers?.cookie, 'ssai_sess');
    const q = typeof req.query?.innerToken === 'string' ? req.query.innerToken : '';
    for (const t of [bearer, cookie, q]) {
      const u = this.verify(t);
      if (u) return u;
    }
    return null;
  }

  logout(req: { headers: Record<string, any> }) {
    const user = this.fromRequest(req);
    if (user?.sid) this.admin.endSession(user.sid);
  }

  cookieOf(header: string | undefined, name: string): string {
    if (!header) return '';
    for (const part of header.split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k === name) return decodeURIComponent(v.join('='));
    }
    return '';
  }
}
