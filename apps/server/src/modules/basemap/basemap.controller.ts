import { Controller, Get, Query, Res } from '@nestjs/common';

/**
 * 底图瓦片代理
 *
 * 浏览器直连第三方底图会踩两个坑：跨域污染 canvas（贴图取不到）、以及企业内网被墙。
 * 这里统一由服务端取瓦片再转给前端，前端即可安全地把瓦片拼成三维沙盘的底图贴图。
 *
 * 默认高德（国内可直连、免 key、中文标注）；天地图需要 tk，配了 BASEMAP_TDT_TK 自动切换。
 *   /api/basemap/tile?z=12&x=3372&y=1551&style=vector|satellite
 */
@Controller('basemap')
export class BasemapController {
  private readonly cache = new Map<string, { buf: Buffer; type: string; at: number }>();

  @Get('tile')
  async tile(
    @Query('z') z: string,
    @Query('x') x: string,
    @Query('y') y: string,
    @Res() res: any,
    @Query('style') style = 'vector',
    @Query('tk') tk?: string,
  ) {
    const zi = Number(z);
    const xi = Number(x);
    const yi = Number(y);
    if (!Number.isFinite(zi) || !Number.isFinite(xi) || !Number.isFinite(yi) || zi < 1 || zi > 19) {
      res.status(400).send('bad tile');
      return;
    }
    const kind = style === 'satellite' ? 'satellite' : 'vector';
    const key = `${kind}/${zi}/${xi}/${yi}/${tk ? 'k' : 'n'}`;
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < 12 * 3600 * 1000) {
      res.setHeader('Content-Type', hit.type);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=43200');
      res.send(hit.buf);
      return;
    }

    const urls = this.buildUrls(kind, zi, xi, yi, tk);
    for (const url of urls) {
      try {
        const r = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 SmartScreen/1.0', Referer: 'https://www.amap.com/' },
          signal: AbortSignal.timeout(6000),
        });
        if (!r.ok) continue;
        const type = r.headers.get('content-type') ?? 'image/png';
        if (!type.startsWith('image')) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 100) continue;
        if (this.cache.size > 2000) this.cache.clear();
        this.cache.set(key, { buf, type, at: Date.now() });
        res.setHeader('Content-Type', type);
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'public, max-age=43200');
        res.send(buf);
        return;
      } catch {
        /* 换下一个源 */
      }
    }
    res.status(502).send('tile fetch failed');
  }

  private buildUrls(kind: 'vector' | 'satellite', z: number, x: number, y: number, tk?: string): string[] {
    const tdtKey = tk ?? process.env.BASEMAP_TDT_TK;
    if (tdtKey) {
      // 天地图：vec 矢量底图 + cva 注记；img 影像 + cia 注记
      const layer = kind === 'satellite' ? 'img' : 'vec';
      return [
        `https://t0.tianditu.gov.cn/${layer}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${tdtKey}`,
      ];
    }
    // 高德有 4 台镜像，单台偶发抽风会让整屏底图变黑，这里按顺序全试一遍
    const order = [1, 2, 3, 4].map((i) => 1 + ((x + y + i - 1) % 4));
    if (kind === 'satellite') {
      return order.map((s) => `https://webst0${s}.is.autonavi.com/appmaptile?style=6&x=${x}&y=${y}&z=${z}`);
    }
    return order.map((s) => `https://webrd0${s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=${x}&y=${y}&z=${z}`);
  }
}