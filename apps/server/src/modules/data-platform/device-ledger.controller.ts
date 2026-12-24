import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query, UseFilters,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { V1ExceptionFilter } from './data-platform.filter';
import {
  DeviceLedgerService, FRESH_MS, POINT_PROTOCOLS,
  type AssetInput, type PointInput, type ReadingInput,
} from './device-ledger.service';

interface Envelope<T> {
  code: number;
  message: string;
  requestId: string;
  data: T;
}

const DEFAULT_TENANT = 'local-bjgd';

/**
 * 设备台账与点位映射（v1）。
 *
 * 与 /api/v1/assets、/api/v1/points 的只读查询并存：
 * 那两个是给大屏和报表取数的既有契约，这里补的是"谁能改台账、怎么配映射、网关怎么回填最近值"。
 */
@Controller('v1')
@UseFilters(V1ExceptionFilter)
export class DeviceLedgerController {
  constructor(private readonly ledger: DeviceLedgerService) {}

  private ok<T>(data: T): Envelope<T> {
    return { code: 0, message: 'ok', requestId: randomUUID(), data };
  }

  /** 协议与枚举：前端下拉直接读，避免前后端各写一份 */
  @Get('devices/meta')
  meta() {
    return this.ok({
      protocols: POINT_PROTOCOLS,
      assetStatus: ['online', 'offline', 'maintenance', 'retired'],
      dataTypes: ['float', 'int', 'bool', 'string'],
      freshMs: FRESH_MS,
    });
  }

  /* ---------------- 设备 ---------------- */

  @Get('devices')
  list(
    @Query('tenantId') tenantId?: string,
    @Query('siteId') siteId?: string,
    @Query('keyword') keyword?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ok(this.ledger.listAssets({ tenantId, siteId, keyword, limit: Number(limit) }));
  }

  @Get('devices/:id')
  detail(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.ok(this.ledger.getAsset(id, tenantId || DEFAULT_TENANT));
  }

  @Post('devices')
  create(@Body() body: AssetInput & { tenantId?: string }) {
    return this.ok(this.ledger.createAsset(body, body.tenantId || DEFAULT_TENANT));
  }

  @Patch('devices/:id')
  update(@Param('id') id: string, @Body() body: AssetInput & { tenantId?: string }) {
    return this.ok(this.ledger.updateAsset(id, body, body.tenantId || DEFAULT_TENANT));
  }

  @Delete('devices/:id')
  remove(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.ok(this.ledger.deleteAsset(id, tenantId || DEFAULT_TENANT));
  }

  /* ---------------- 点位 ---------------- */

  /** 全量点位清单（台账视图）：与 device 详情里的 points 同一套字段 */
  @Get('points')
  points(
    @Query('assetId') assetId?: string,
    @Query('keyword') keyword?: string,
    @Query('limit') limit?: string,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.ok(this.ledger.listPoints({
      tenantId: tenantId || DEFAULT_TENANT,
      assetId,
      keyword,
      limit: limit ? Number(limit) : 500,
    }));
  }

  @Get('points/latest')
  latestBatch(@Query('ids') ids: string, @Query('tenantId') tenantId?: string) {
    const list = String(ids ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    return this.ok(this.ledger.latestBatch(list, tenantId || DEFAULT_TENANT));
  }

  @Get('points/:id/latest')
  latest(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.ok(this.ledger.latest(id, tenantId || DEFAULT_TENANT));
  }

  /**
   * 大屏取数契约：绑在数据源上的就是这条，扁平结构，指标卡/表格不用配 dataPath。
   * 例：GET /api/v1/points/pt-63dc3726/metric → { label, value, unit, status, items[] }
   */
  @Get('points/metric')
  metricBatch(@Query('ids') ids: string, @Query('tenantId') tenantId?: string) {
    const list = String(ids ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    return this.ok(this.ledger.metricBatch(list, tenantId || DEFAULT_TENANT));
  }

  /**
   * 点位时序：趋势图专用。返回 {categories, series}，ChartBase 直接渲染。
   * 例：GET /api/v1/points/pt-a78555f7/series?window=24h&bucket=5m
   */
  @Get('points/:id/series')
  series(
    @Param('id') id: string,
    @Query('window') window?: string,
    @Query('bucket') bucket?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.ok(this.ledger.series(id, { window, bucket, from, to, limit }, tenantId || DEFAULT_TENANT));
  }

  @Get('points/:id/metric')
  metric(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.ok(this.ledger.metric(id, tenantId || DEFAULT_TENANT));
  }

  @Post('devices/:id/points')
  createPoint(@Param('id') id: string, @Body() body: PointInput & { tenantId?: string }) {
    return this.ok(this.ledger.createPoint(id, body, body.tenantId || DEFAULT_TENANT));
  }

  @Patch('points/:id')
  updatePoint(@Param('id') id: string, @Body() body: PointInput & { tenantId?: string }) {
    return this.ok(this.ledger.updatePoint(id, body, body.tenantId || DEFAULT_TENANT));
  }

  @Delete('points/:id')
  removePoint(@Param('id') id: string, @Query('tenantId') tenantId?: string) {
    return this.ok(this.ledger.deletePoint(id, tenantId || DEFAULT_TENANT));
  }

  /**
   * 网关回填测点读数。
   * 现场网关读一次 Modbus/OPC UA，把值按 pointId 推到这里，大屏即可实时。
   */
  @Post('points/:id/reading')
  ingestReading(@Param('id') id: string, @Body() body: ReadingInput & { tenantId?: string }) {
    return this.ok(this.ledger.ingestReading(id, body, body.tenantId || DEFAULT_TENANT));
  }
}
