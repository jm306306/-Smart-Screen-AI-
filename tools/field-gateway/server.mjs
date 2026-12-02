#!/usr/bin/env node
/**
 * 现场网关联调模拟器（本地联调用，不代表客户现场）。
 *
 * 作用：按 /field/<projectId>/<pageId>/<dataset> 暴露标准 JSON 接口，
 * 基于项目种子数据注入随时间变化的模拟量（压力、负荷、告警数等），
 * 用来验证「后台批量绑定 → 服务端代理取数 → 前台刷新」整条链路。
 *
 * 生产接入时，把后台「现场接入」里的基地址换成客户 SCADA/API 网关即可，
 * 本文件不需要部署。
 *
 * 用法：node tools/field-gateway/server.mjs  （默认 :4010）
 */
import http from 'node:http';

const PORT = Number(process.env.FIELD_PORT || 4010);
const API = process.env.SSAI_API || 'http://127.0.0.1:3000';
const startedAt = Date.now();

function mutate(value, now, index, key) {
  if (Array.isArray(value)) return value.map((item, i) => mutate(item, now, i));
  // 年份/编号等标识字段不做数值扰动，否则联调时 2025 会变成 1893
  if (typeof value === 'string' && /^(year|date|time|ts|code|id|no)$/i.test(key ?? '')) return value;
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = mutate(v, now, undefined, k);
    return out;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const wave = 0.94 + 0.1 * Math.sin(now / 18000 + value);
    const scaled = value * wave;
    return Math.abs(value) >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10;
  }
  if (typeof value === 'string' && /^\d{1,2}:\d{2}(:\d{2})?$/.test(value)) {
    const d = new Date(now);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)) {
    const num = Number(value);
    const wave = 0.94 + 0.1 * Math.sin(now / 18000 + num);
    const scaled = num * wave;
    return String(Number.isInteger(num) ? Math.round(scaled) : Math.round(scaled * 10) / 10);
  }
  return value;
}

function route(pathname) {
  const m = pathname.match(/^\/field\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (!m) return null;
  return { projectId: decodeURIComponent(m[1]), pageId: decodeURIComponent(m[2]), dataset: decodeURIComponent(m[3]) };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, role: 'field-gateway-simulator', uptime: Math.round((Date.now() - startedAt) / 1000) }));
    return;
  }
  const r = route(url.pathname);
  if (!r) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found', expected: '/field/<projectId>/<pageId>/<dataset>' }));
    return;
  }
  try {
    const seedUrl = `${API}/api/studio/projects/${encodeURIComponent(r.projectId)}/data/${encodeURIComponent(r.pageId)}/${encodeURIComponent(r.dataset)}?source=seed`;
    const upstream = await fetch(seedUrl, { headers: { Accept: 'application/json' } });
    if (!upstream.ok) throw new Error(`seed HTTP ${upstream.status}`);
    const seed = await upstream.json();
    const data = mutate(seed, Date.now());
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Field-Source': 'gateway-simulator',
    });
    res.end(JSON.stringify({ code: 200, source: 'field-gateway', ts: new Date().toISOString(), data }));
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 502, message: e instanceof Error ? e.message : String(e) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[field-gateway] http://127.0.0.1:${PORT}/field/<project>/<page>/<dataset>  upstream=${API}`);
});
