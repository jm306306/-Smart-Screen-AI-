import { Body, Controller, Get, Post } from '@nestjs/common';

/**
 * Mock 统一登录（本地演示闭环）
 * 业务事实：所有客户项目用同一登录接口契约，仅服务（gateway/环境）不同。
 * 本地开发时选择"演示环境"（loginBase=/api/mock），由本控制器模拟
 * 真实网关的登录 / 用户信息 / 三级 Token 校验链路，无需任何真实服务。
 */
@Controller('mock')
export class MockAuthController {
  @Post('login')
  login(@Body() body: { username?: string; password?: string }) {
    const username = body?.username || 'admin';
    if (!body?.password) {
      return { code: 400, message: '请输入密码' };
    }
    return {
      code: 200,
      data: {
        token: `mock-token-${username}`,
        innerToken: `mock-inner-${username}`,
        user: { username, name: '演示用户', roles: ['admin'] },
      },
      message: '登录成功',
    };
  }

  @Post('getInfo')
  getInfo(@Body() body: { username?: string }) {
    return {
      code: 200,
      data: { username: body?.username ?? 'admin', name: '演示用户', roles: ['admin'] },
    };
  }

  @Post('logout')
  logout() {
    return { code: 200, data: null, message: '已退出' };
  }

  @Post('captcha')
  captcha() {
    return { code: 200, data: { captcha: '8888', captchaId: 'mock-captcha' } };
  }
}

/** 网关鉴权三接口（三级 Token 链路 mock：cloudToken → innerToken 校验/刷新） */
@Controller('auth')
export class MockGatewayController {
  @Post('verifyCloudToken')
  verifyCloudToken(@Body() body: { cloudToken?: string }) {
    if (!body?.cloudToken) return { code: 401, message: 'cloudToken 缺失' };
    return { code: 200, data: { innerToken: `mock-inner-${body.cloudToken.slice(0, 8)}`, valid: true } };
  }

  @Post('checkInnerToken')
  checkInnerToken() {
    return { code: 200, data: { valid: true } };
  }

  @Post('refreshInnerToken')
  refreshInnerToken() {
    return { code: 200, data: { innerToken: `mock-inner-refresh-${Date.now()}` } };
  }

  @Get('health')
  health() {
    return { ok: true, service: 'mock-auth' };
  }
}
