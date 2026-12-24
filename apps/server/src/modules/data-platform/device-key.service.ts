import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseService } from './db/database.service';

const DEFAULT_TENANT = 'local-bjgd';
const KEY_PREFIX = 'dkey_';
const STATUS = ['enabled', 'disabled'];

export interface DeviceKeyRow {
  id: string;
  tenant_id: string;
  gateway_id: string;
  name: string;
  prefix: string;
  status: string;
  last_used: string | null;
  created_at: string | null;
  created_by: string | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function hashKey(plain: string): string {
  return createHash('sha256').update(plain).digest('hex');
}

/**
 * 网关接入凭证。
 *
 * 现场网关没有"人"的账号，不能让它共用管理员令牌——一台被拎走的网关
 * 等于整个后台。所以给每个 gateway_id 发一把独立 key：
 *  - 只能推这一台网关名下设备的点位（按 asset.gateway_id 校验归属）
 *  - 只能写读数，不能读台账、不能改配置
 *  - 库里只存 sha256 与前缀，明文只在创建那一刻返回一次
 */
@Injectable()
export class DeviceKeyService {
  constructor(private readonly db: DatabaseService) {}

  list(tenantId = DEFAULT_TENANT): DeviceKeyRow[] {
    return this.db.all<DeviceKeyRow>(
      `SELECT id, tenant_id, gateway_id, name, prefix, status, last_used, created_at, created_by
       FROM device_key WHERE tenant_id = ? ORDER BY created_at DESC`,
      tenantId,
    );
  }

  /** 现有资产里出现过的网关，给后台下拉用 */
  gateways(tenantId = DEFAULT_TENANT): Array<{ gatewayId: string; assetCount: number; keyCount: number }> {
    return this.db.all<{ gatewayId: string; assetCount: number; keyCount: number }>(
      `SELECT a.gateway_id AS gatewayId, COUNT(*) AS assetCount,
              (SELECT COUNT(*) FROM device_key k WHERE k.gateway_id = a.gateway_id AND k.tenant_id = a.tenant_id) AS keyCount
       FROM asset a
       WHERE a.tenant_id = ? AND IFNULL(a.gateway_id, '') <> ''
       GROUP BY a.gateway_id ORDER BY a.gateway_id`,
      tenantId,
    );
  }

  create(input: { gatewayId?: string; name?: string; actor?: string }, tenantId = DEFAULT_TENANT) {
    const gatewayId = String(input.gatewayId ?? '').trim();
    const name = String(input.name ?? '').trim();
    if (!gatewayId) throw new BadRequestException('网关 ID 不能为空');
    if (gatewayId.length > 64) throw new BadRequestException('网关 ID 过长');
    if (name.length > 32) throw new BadRequestException('凭证名称最多 32 字');
    if (!name) throw new BadRequestException('凭证名称不能为空');

    const assets = this.db.get<{ c: number }>(
      'SELECT COUNT(*) AS c FROM asset WHERE tenant_id = ? AND gateway_id = ?',
      tenantId, gatewayId,
    );
    if (!assets || Number(assets.c) === 0) {
      throw new BadRequestException(`网关 ${gatewayId} 下还没有设备，请先在设备台账里登记`);
    }

    const plain = `${KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
    const id = `dk-${randomBytes(6).toString('hex')}`;
    this.db.run(
      `INSERT INTO device_key (id, tenant_id, gateway_id, name, prefix, key_hash, status, last_used, created_at, created_by)
       VALUES (?,?,?,?,?,?, 'enabled', NULL, ?, ?)`,
      id, tenantId, gatewayId, name, plain.slice(0, 12), hashKey(plain), nowIso(), input.actor ?? 'admin',
    );
    return {
      id, gatewayId, name, prefix: plain.slice(0, 12),
      /** 明文只在这里返回一次，之后库里只有 sha256 */
      key: plain,
      note: '请立即保存，关闭后无法再次查看；丢失只能重新生成',
    };
  }

  update(id: string, input: { name?: string; status?: string }, tenantId = DEFAULT_TENANT) {
    const row = this.get(id, tenantId);
    const status = input.status === undefined ? row.status : String(input.status);
    if (!STATUS.includes(status)) throw new BadRequestException(`状态只能是 ${STATUS.join(' / ')}`);
    const name = input.name === undefined ? row.name : String(input.name).trim();
    if (!name) throw new BadRequestException('凭证名称不能为空');
    if (name.length > 32) throw new BadRequestException('凭证名称最多 32 字');
    this.db.run('UPDATE device_key SET name = ?, status = ? WHERE id = ? AND tenant_id = ?', name, status, id, tenantId);
    return { ok: true, id, status };
  }

  remove(id: string, tenantId = DEFAULT_TENANT) {
    this.get(id, tenantId);
    this.db.run('DELETE FROM device_key WHERE id = ? AND tenant_id = ?', id, tenantId);
    return { ok: true, id };
  }

  private get(id: string, tenantId = DEFAULT_TENANT): DeviceKeyRow {
    const row = this.db.get<DeviceKeyRow>(
      `SELECT id, tenant_id, gateway_id, name, prefix, status, last_used, created_at, created_by
       FROM device_key WHERE id = ? AND tenant_id = ?`,
      id, tenantId,
    );
    if (!row) throw new NotFoundException(`凭证 ${id} 不存在`);
    return row;
  }

  /** 只验凭证本身（网关启动探活用），不涉及具体点位 */
  identify(plain: string): { tenantId: string; gatewayId: string; keyId: string } {
    const raw = String(plain ?? '').trim();
    if (!raw.startsWith(KEY_PREFIX)) throw new UnauthorizedException({ code: 401, message: '设备凭证格式不正确' });
    const row = this.db.get<DeviceKeyRow & { key_hash: string }>('SELECT * FROM device_key WHERE key_hash = ?', hashKey(raw));
    if (!row) throw new UnauthorizedException({ code: 401, message: '设备凭证无效' });
    if (row.status !== 'enabled') throw new ForbiddenException({ code: 403, message: '设备凭证已停用' });
    this.db.run('UPDATE device_key SET last_used = ? WHERE id = ?', nowIso(), row.id);
    return { tenantId: row.tenant_id, gatewayId: row.gateway_id, keyId: row.id };
  }

  /**
   * 校验一把明文 key 能否推某个点位的读数。
   * 失败一律抛异常（401 无效 / 403 越权），不返回布尔值让调用方自己判断。
   */
  assertCanPush(plain: string, pointId: string): { tenantId: string; gatewayId: string } {
    const row = this.identify(plain);

    const point = this.db.get<{ gateway_id: string | null }>(
      `SELECT a.gateway_id FROM point p LEFT JOIN asset a ON a.id = p.asset_id WHERE p.id = ?`,
      pointId,
    );
    if (!point) throw new NotFoundException(`测点 ${pointId} 不存在`);
    if (!point.gateway_id || point.gateway_id !== row.gatewayId) {
      throw new ForbiddenException({
        code: 403,
        message: `凭证属于网关 ${row.gatewayId}，无权写测点 ${pointId}（属网关 ${point.gateway_id ?? '未登记'}）`,
      });
    }

    return { tenantId: row.tenantId, gatewayId: row.gatewayId };
  }
}
