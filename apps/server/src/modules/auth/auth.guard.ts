import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService, Role } from './auth.service';

/** 无需会话即可访问：登录类接口 + mock 数据 + 健康检查 */
const PUBLIC_PREFIXES = [
  '/api/auth/login',
  '/api/auth/inner',
  '/api/auth/doctor',
  '/api/auth/patient',
  '/api/auth/logout',
  '/api/auth/health',
  '/api/mock/',
  '/api/health',
];

/** 只允许管理端：后台的全域写读都在这里（含用户、角色、字典、配置、审计） */
const ADMIN_PREFIXES = ['/api/admin/', '/api/agent/'];

/** 读放开、写要管理端：页面配置、项目管理、数据平台、资源、安防 */
const ADMIN_WRITE_PREFIXES = ['/api/configs/', '/api/studio/', '/api/projects/', '/api/data-platform/', '/api/assets/', '/api/security/', '/api/basemap/', '/api/v1/'];

/**
 * 全局会话守卫（APP_GUARD）。
 *
 * 设计原则：
 *  1. 默认拒绝：没有合法会话一律 401，只有白名单和 GET 演示读放行；
 *  2. 写操作按角色收口：医疗写入要 doctor/admin，配置与后台写入要 admin；
 *  3. 大屏 iframe 可直接带 ?innerToken= 首跳，之后靠签名 cookie 续用；
 *  4. 失败要能说清是谁被拒：401 未登录 / 403 角色不够，便于前端区分"去登录"还是"无权限"。
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const res = ctx.switchToHttp().getResponse();
    const path = String(req.path ?? req.url ?? '').split('?')[0];
    const method = String(req.method ?? 'GET').toUpperCase();

    if (PUBLIC_PREFIXES.some((p) => path.startsWith(p))) return true;

    const user = this.auth.fromRequest(req);
    if (!user) {
      // 大屏首跳带 innerToken 时直接换取会话，省掉前端一次显式调用
      const raw = typeof req.query?.innerToken === 'string' ? req.query.innerToken : '';
      const inner = raw ? this.auth.inner(raw) : null;
      if (inner) {
        req.user = this.auth.verify(inner.token);
        res?.cookie?.('ssai_sess', inner.token, this.cookieOptions());
        return true;
      }
      throw new UnauthorizedException({ code: 401, message: '未登录或会话已过期' });
    }

    req.user = user;
    if (ADMIN_PREFIXES.some((p) => path.startsWith(p))) return this.require(user.role, res, ['admin'], path);
    if (ADMIN_WRITE_PREFIXES.some((p) => path.startsWith(p))) {
      if (method === 'GET' || method === 'HEAD') return true;
      return this.require(user.role, res, ['admin'], path);
    }
    // 医疗域：读放开，写要医生或管理员（患者端只读）
    if (path.startsWith('/api/medical/')) {
      if (method === 'GET' || method === 'HEAD') return true;
      return this.require(user.role, res, ['admin', 'doctor'], path);
    }
    return true;
  }

  private require(role: Role, res: any, allowed: Role[], path: string): boolean {
    if (!allowed.includes(role)) {
      throw new ForbiddenException({ code: 403, message: `当前角色（${role}）无权访问 ${path}` });
    }
    void res;
    return true;
  }

  cookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 8 * 3600 * 1000,
      secure: false,
    };
  }
}
