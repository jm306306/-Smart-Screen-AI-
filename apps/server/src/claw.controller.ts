import {
  Body,
  Controller,
  Header,
  Headers,
  HttpCode,
  HttpException,
  Param,
  Post,
} from '@nestjs/common';

// 仅代理只读岗位接口。由 AI-Claw 按访问码核对租户、项目、页面和有效期。
@Controller('v1/claw')
export class ClawController {
  @Post(':method')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  async request(
    @Param('method') method: string,
    @Headers('origin') origin: string,
    @Headers('x-screen-key') key: string,
    @Body() body: Record<string, unknown>,
  ) {
    const allowed = process.env.SSAI_CLAW_ORIGIN;
    if (
      !allowed ||
      !origin ||
      origin === 'null' ||
      allowed !== origin ||
      !['widget', 'chat', 'trend', 'point', 'page'].includes(method)
    ) {
      throw new HttpException('岗位服务未开放', 403);
    }
    if (!/^[a-f0-9]{64}$/.test(key || ''))
      throw new HttpException('请检查岗位访问码', 401);
    const port = Number(process.env.SSAI_CLAW_PORT || 4170);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new HttpException('岗位配置异常', 503);
    const response = await fetch(
      'http://127.0.0.1:' + port + '/v1/screen/' + method,
      {
        method: 'POST',
        headers: { 'X-Screen-Key': key, 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(55000),
        body: JSON.stringify(body),
      },
    ).catch(() => {
      throw new HttpException('岗位服务不可用', 502);
    });
    if (!response.ok)
      throw new HttpException(
        '岗位请求失败',
        response.status >= 400 ? response.status : 502,
      );
    return response.json().catch(() => {
      throw new HttpException('岗位响应异常', 502);
    });
  }
}
