import {
  Body, Controller, Delete, Get, Headers, Param, Patch, Post, Query, Req, UseFilters,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { V1ExceptionFilter } from './data-platform.filter';
import { DeviceKeyService } from './device-key.service';
import { DeviceLedgerService, type ReadingInput } from './device-ledger.service';

interface Envelope<T> {
  code: number;
  message: string;
  requestId: string;
  data: T;
}

const DEFAULT_TENANT = 'local-bjgd';

/**
 * 网关接入凭证 + 网关推数通道。
 *
 * 两条路都能推数：
 *  1. 后台/联调：带管理员会话（Authorization 或 cookie），用于「回填」按钮
 *  2. 现场网关：带 X-Device-Key，只能写自己网关名下点位
 * 除此之外一律拒绝——不给"匿名 + 猜 pointId"留口子。
 */
@Controller('v1')
@UseFilters(V1ExceptionFilter)
export class DeviceKeyController {
  constructor(
    private readonly keys: DeviceKeyService,
    private readonly ledger: DeviceLedgerService,
  ) {}

  private ok<T>(data: T): Envelope<T> {
    return { code: 0, message: 'ok', requestId: randomUUID(), data };
  }

  /* ---------------- 凭证管理（后台） ---------------- */

  @Get('device-keys')
  list(@Query('tenantId') tenantId?: string) {
    return this.ok({ items: this.keys.list(tenantId || DEFAULT_TENANT) });
  }

  @Get('device-keys/gateways')
  gateways(@Query('tenantId') tenantId?: string) {
    return this.ok({ items: this.keys.gateways(tenantId || DEFAULT_TENANT) });
  }

  @Post('device-keys')
  create(@Body() body: { gatewayId?: string; name?: string; actor?: string; tenantId?: string }) {
    return this.ok(this.keys.create(body, body.tenantId || DEFAULT_TENANT));
  }

  @Patch('device-keys/:id')
  update(
    @Param('id') id: string,
    @Body() body: { name?: string; status?: string; tenantId?: string },
  ) {
    return this.ok(this.keys.update(id, body, body.tenantId || DEFAULT_TENANT));
  }

  @Delete('device-keys/:id')
  remove(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.ok(this.keys.remove(id, tenantId || DEFAULT_TENANT));
  }

  /* ---------------- 网关推数 ---------------- */

  /**
   * 推数入口：admin 会话或设备 key 二选一。
   * key 的合法性、网关归属都在 service 里判，controller 只做"用哪条身份"的分流。
   */
  @Post('ingest/:pointId')
  ingest(
    @Param('pointId') pointId: string,
    @Body() body: ReadingInput,
    @Headers('x-device-key') deviceKey?: string,
    @Req() req?: any,
  ) {
    const isAdmin = req?.user?.role === 'admin';
    if (!isAdmin) {
      if (!deviceKey) throw new UnauthorizedException({ code: 401, message: '缺少设备凭证（X-Device-Key）' });
      const { tenantId } = this.keys.assertCanPush(deviceKey, pointId);
      return this.ok(this.ledger.ingestReading(pointId, body, tenantId));
    }
    return this.ok(this.ledger.ingestReading(pointId, body, DEFAULT_TENANT));
  }

  /** 设备自查：这把 key 能不能用、绑的是哪台网关（网关启动时探活） */
  @Get('ingest/whoami')
  whoami(@Headers('x-device-key') deviceKey?: string, @Req() req?: any) {
    if (req?.user?.role === 'admin') {
      return this.ok({ role: 'admin', tenantId: DEFAULT_TENANT });
    }
    if (!deviceKey) throw new UnauthorizedException({ code: 401, message: '缺少设备凭证（X-Device-Key）' });
    const { tenantId, gatewayId, keyId } = this.keys.identify(deviceKey);
    return this.ok({ role: 'device', tenantId, gatewayId, keyId });
  }
}
