import { BadRequestException, Body, Controller, Get, HttpCode, Post, Res, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';

/**
 * 兼容层：前端登录契约仍是「/api/mock/login → {token}」。
 * 但不再无条件发 token：这里复用真实账号校验（admin_user + scrypt），
 * 密码错误一律 401，避免"随便输个密码就进后台"。
 */
@Controller('mock')
export class MockAuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(200)
  login(@Body() body: { username?: string; account?: string; password?: string }, @Res({ passthrough: true }) res: any) {
    const account = (body?.account ?? body?.username ?? '').trim();
    const password = body?.password ?? '';
    if (!account || !password) throw new BadRequestException({ code: 400, message: '请输入账号和密码' });
    const r = this.auth.login(account, password);
    if (!r) throw new UnauthorizedException({ code: 401, message: '账号或密码不正确' });
    res.cookie('ssai_sess', r.token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 8 * 3600 * 1000 });
    return {
      code: 200,
      data: { token: r.token, innerToken: r.token, user: r.user },
      message: '登录成功',
    };
  }

  @Post('getInfo')
  getInfo(@Body() body: { username?: string }) {
    return { code: 200, data: { username: body?.username ?? 'admin', name: '演示用户', roles: ['admin'] } };
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: any) {
    res.clearCookie('ssai_sess', { path: '/' });
    return { code: 200, data: null, message: '已退出' };
  }

  @Post('captcha')
  captcha() {
    return { code: 200, data: { captcha: '8888', captchaId: 'mock-captcha' } };
  }
}

/** 网关鉴权三接口（三级 Token 链路：cloudToken → innerToken）；校验交给 AuthService */
@Controller('auth')
export class MockGatewayController {
  constructor(private readonly auth: AuthService) {}

  @Post('verifyCloudToken')
  verifyCloudToken(@Body() body: { cloudToken?: string }) {
    if (!body?.cloudToken) return { code: 401, message: 'cloudToken 缺失' };
    const r = this.auth.inner(body.cloudToken);
    if (!r) return { code: 403, message: 'cloudToken 校验失败' };
    return { code: 200, data: { innerToken: r.token, valid: true } };
  }

  @Post('checkInnerToken')
  checkInnerToken() {
    return { code: 200, data: { valid: true } };
  }

  @Post('refreshInnerToken')
  refreshInnerToken(@Body() body: { innerToken?: string }) {
    const r = this.auth.inner(body?.innerToken);
    if (!r) return { code: 403, message: 'innerToken 校验失败' };
    return { code: 200, data: { innerToken: r.token } };
  }

  @Get('health')
  health() {
    return { ok: true, service: 'mock-auth' };
  }
}
