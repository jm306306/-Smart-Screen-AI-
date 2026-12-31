import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';

/** 会话入口：登录 / 内嵌 / 医生端 / 患者端 / 退出 / 我是谁 */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** 账号密码登录（admin_user + scrypt 校验），成功后下发 httpOnly 会话 cookie */
  @Post('login')
  @HttpCode(200)
  login(@Body() body: { username?: string; account?: string; password?: string }, @Res({ passthrough: true }) res: any) {
    const account = (body?.account ?? body?.username ?? '').trim();
    const password = body?.password ?? '';
    if (!account || !password) throw new BadRequestException({ code: 400, message: '账号和密码不能为空' });
    const r = this.auth.login(account, password);
    if (!r) throw new UnauthorizedException({ code: 401, message: '账号或密码不正确' });
    res.cookie('ssai_sess', r.token, this.cookieOptions());
    return { code: 200, data: { token: r.token, user: r.user }, message: '登录成功' };
  }

  /** 大屏 iframe / 嵌入页换取会话；strict 模式下必须与 SSAI_INNER_TOKEN 一致 */
  @Post('inner')
  @HttpCode(200)
  inner(@Body() body: { innerToken?: string }, @Res({ passthrough: true }) res: any) {
    const r = this.auth.inner(body?.innerToken);
    if (!r) throw new ForbiddenException({ code: 403, message: '内嵌会话校验失败（strict 模式需配置 SSAI_INNER_TOKEN）' });
    res.cookie('ssai_sess', r.token, this.cookieOptions());
    return { code: 200, data: { token: r.token, user: r.user } };
  }

  /** 医生端工作台会话（可写医疗单据） */
  @Post('doctor')
  @HttpCode(200)
  doctor(@Body() body: { doctorToken?: string; name?: string }, @Res({ passthrough: true }) res: any) {
    const r = this.auth.doctor(body?.doctorToken ?? body?.name);
    if (!r) throw new ForbiddenException({ code: 403, message: '医生端会话校验失败' });
    res.cookie('ssai_sess', r.token, this.cookieOptions());
    return { code: 200, data: { token: r.token, user: r.user } };
  }

  /** 患者端 H5 会话（只读） */
  @Post('patient')
  @HttpCode(200)
  patient(@Body() body: { patientToken?: string }, @Res({ passthrough: true }) res: any) {
    const r = this.auth.patient(body?.patientToken);
    if (!r) throw new ForbiddenException({ code: 403, message: '患者端会话校验失败' });
    res.cookie('ssai_sess', r.token, this.cookieOptions());
    return { code: 200, data: { token: r.token, user: r.user } };
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Req() req: any, @Res({ passthrough: true }) res: any) {
    this.auth.logout(req);
    res.clearCookie('ssai_sess', { path: '/' });
    return { code: 200, data: null, message: '已退出' };
  }

  @Get('me')
  me(@Req() req: any) {
    return { code: 200, data: { user: req.user ?? null } };
  }

  @Get('health')
  health() {
    return { ok: true, service: 'auth', mode: this.auth.mode };
  }

  private cookieOptions() {
    // 生产走 HTTPS 时置 SSAI_COOKIE_SECURE=1，会话 cookie 只走加密信道。
    // 默认 false 是为了本地 http://localhost 开发能登录——上生产必须显式打开。
    return {
      httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge: 8 * 3600 * 1000,
      secure: process.env.SSAI_COOKIE_SECURE === '1',
    };
  }
}
