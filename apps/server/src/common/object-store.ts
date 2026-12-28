import { createHash, createHmac } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * 对象存储适配层
 *
 * 为什么要有这一层：附件（原始记录、现场照片、签名图）现在是直接写本地目录，
 * 单机能用；客户私有化时要"多节点共享 + 异地留存"，就必须能切 S3 兼容存储（MinIO/OSS/COS）。
 * 这里把"写、读、删、探针"收敛成四个方法，LIMS 只依赖接口，不关心落地在哪。
 *
 * 默认 driver=local：根目录就是原来的 .data/lims-attach，key 就是文件名——老数据零迁移。
 * 配了 SSAI_OBJECT_STORAGE_ENDPOINT 则 driver=s3：本地照写（读优先本地，快），同时镜像到 S3。
 * 镜像失败不阻断业务，但会在 probe 与自检里暴露出来——"配了却没真写进去"是最坑的状态。
 */

export interface ObjectStoreOptions {
  root: string;
  endpoint?: string;
  bucket?: string;
  accessKey?: string;
  secretKey?: string;
  region?: string;
  prefix?: string;
}

export interface ProbeResult {
  ok: boolean;
  driver: 'local' | 's3';
  detail: string;
  ms: number;
}

const MIME_EXT_GUARD = /^[A-Za-z0-9._-]+$/;

export class ObjectStore {
  readonly driver: 'local' | 's3';
  private readonly root: string;
  private readonly endpoint?: URL;
  private readonly bucket: string;
  private readonly accessKey?: string;
  private readonly secretKey?: string;
  private readonly region: string;
  private readonly prefix: string;

  constructor(opts: ObjectStoreOptions) {
    this.root = opts.root;
    fs.mkdirSync(this.root, { recursive: true });
    this.bucket = opts.bucket || 'ssai';
    this.accessKey = opts.accessKey;
    this.secretKey = opts.secretKey;
    this.region = opts.region || 'us-east-1';
    this.prefix = (opts.prefix || '').replace(/^\/+|\/+$/g, '');
    let url: URL | undefined;
    try { url = opts.endpoint ? new URL(opts.endpoint) : undefined; } catch { url = undefined; }
    // 端点给了但 key 没给 → 仍然算 local，否则会变成"配了 S3 其实一直在失败"
    this.driver = url && opts.accessKey && opts.secretKey ? 's3' : 'local';
    this.endpoint = url;
  }

  private localPath(key: string): string {
    const clean = key.split('/').filter((x) => x && x !== '.' && x !== '..' && MIME_EXT_GUARD.test(x)).join('/');
    if (!clean) throw new Error('非法对象键');
    const full = path.join(this.root, clean);
    if (!full.startsWith(this.root)) throw new Error('对象键越界');
    return full;
  }

  /** 本地写（S3 模式下同时镜像）。返回字节数，方便调用方核对 */
  put(key: string, buf: Buffer): { key: string; bytes: number } {
    const full = this.localPath(key);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buf);
    if (this.driver === 's3') void this.s3Put(key, buf).catch(() => undefined);
    return { key, bytes: buf.length };
  }

  get(key: string): Buffer | null {
    try { return fs.readFileSync(this.localPath(key)); } catch { return null; }
  }

  del(key: string): void {
    try { fs.unlinkSync(this.localPath(key)); } catch { /* 不存在就算了 */ }
    if (this.driver === 's3') void this.s3Delete(key).catch(() => undefined);
  }

  /**
   * 探针：写 1KB → 读回 → 逐字节比对 → 删掉。
   * 只用"配了没配"判断对象存储，上线评审时会被问死："你怎么知道它真能写？"
   */
  async probe(): Promise<ProbeResult> {
    const started = Date.now();
    const payload = Buffer.from(`probe:${Date.now()}:${'x'.repeat(1000)}`);
    const key = `.probe/${createHash('sha256').update(payload).digest('hex').slice(0, 16)}.bin`;
    try {
      this.put(key, payload);
      const back = this.get(key);
      const roundtrip = Boolean(back && back.equals(payload));
      let mirror: string | null = null;
      if (this.driver === 's3') {
        try {
          const got = await this.s3Get(key);
          mirror = got && got.equals(payload) ? 'S3 镜像读回一致' : 'S3 镜像读回不一致';
        } catch (e) {
          mirror = `S3 镜像失败：${e instanceof Error ? e.message : String(e)}`;
        }
      }
      this.del(key);
      const ok = roundtrip && mirror !== 'S3 镜像读回不一致' && !(mirror ?? '').startsWith('S3 镜像失败');
      return {
        ok,
        driver: this.driver,
        detail: this.driver === 'local'
          ? `本地对象存储回写校验通过（${payload.length}B）`
          : `S3(${this.endpoint?.host ?? '-'}/${this.bucket}) ${mirror ?? '未镜像'}`,
        ms: Date.now() - started,
      };
    } catch (e) {
      return { ok: false, driver: this.driver, detail: `探针失败：${e instanceof Error ? e.message : String(e)}`, ms: Date.now() - started };
    }
  }

  /* ── S3 兼容（AWS SigV4，path-style，MinIO/OSS 都能用）────────── */

  private s3Url(key: string): URL {
    const base = this.endpoint!;
    const objectKey = [this.prefix, key].filter(Boolean).join('/');
    const url = new URL(base.toString());
    url.pathname = `/${this.bucket}/${objectKey}`.replace(/\/{2,}/g, '/');
    return url;
  }

  private sign(method: string, url: URL, body: Buffer): Record<string, string> {
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = createHash('sha256').update(body).digest('hex');
    const canonicalHeaders = `host:${url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = [method, url.pathname, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
    const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, createHash('sha256').update(canonicalRequest).digest('hex')].join('\n');
    const kDate = createHmac('sha256', `AWS4${this.secretKey}`).update(dateStamp).digest();
    const kRegion = createHmac('sha256', kDate).update(this.region).digest();
    const kService = createHmac('sha256', kRegion).update('s3').digest();
    const kSigning = createHmac('sha256', kService).update('aws4_request').digest();
    const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
    return {
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      authorization: `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
  }

  private async s3Put(key: string, buf: Buffer): Promise<void> {
    const url = this.s3Url(key);
    const headers = this.sign('PUT', url, buf);
    const res = await fetch(url, { method: 'PUT', headers: { ...headers, 'content-length': String(buf.length) }, body: buf as unknown as BodyInit });
    if (!res.ok) throw new Error(`PUT ${res.status} ${(await res.text()).slice(0, 120)}`);
  }

  private async s3Get(key: string): Promise<Buffer | null> {
    const url = this.s3Url(key);
    const headers = this.sign('GET', url, Buffer.alloc(0));
    const res = await fetch(url, { method: 'GET', headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GET ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  private async s3Delete(key: string): Promise<void> {
    const url = this.s3Url(key);
    const headers = this.sign('DELETE', url, Buffer.alloc(0));
    await fetch(url, { method: 'DELETE', headers });
  }
}
