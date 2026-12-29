// 轻量 CDP 客户端：headless Chrome + 注入 ssai_sess cookie + 导航/执行/截图
// 用法：import { launch, shot } from './cdp_lib.mjs'
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export async function launch(port, token, width = 1600, height = 1000) {
  const dir = mkdtempSync(join(tmpdir(), `cdp-${port}-`));
  const proc = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--window-size=${width},${height}`,
    `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
    'about:blank',
  ], { stdio: 'ignore' });
  let wsUrl = '';
  for (let i = 0; i < 50 && !wsUrl; i++) {
    try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl; } catch { /* retry */ }
    if (!wsUrl) await new Promise((r) => setTimeout(r, 200));
  }
  if (!wsUrl) throw new Error('chrome did not start');
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pending = new Map();
  const events = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result); }
    else events.push(d);
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Network.setCookie', { name: 'ssai_sess', value: token, url: 'http://localhost:5173/', path: '/' });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function goto(url, ms = 1800) { await S('Page.navigate', { url }); await wait(ms); }
  async function js(expr) {
    const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + JSON.stringify(r.exceptionDetails.exception?.description ?? ''));
    return r.result?.value;
  }
  async function reload(ms = 2200) { await S('Page.reload'); await wait(ms); }
  async function shot(path) {
    const r = await S('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path, Buffer.from(r.data, 'base64'));
    return path;
  }
  async function close() { try { await send('Browser.close'); } catch { /* ignore */ } proc.kill(); }
  return { goto, reload, js, shot, wait, close, port };
}

export async function login(account, password) {
  const r = await fetch('http://localhost:3000/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account, password }) });
  const j = await r.json();
  if (!j?.data?.token) throw new Error('login failed ' + account);
  return j.data.token;
}
export async function api(method, path, body, token) {
  const r = await fetch('http://localhost:3000/api' + path, { method, headers: { 'Content-Type': 'application/json', Cookie: `ssai_sess=${token}` }, body: body === undefined || body === null || method === 'GET' ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (r.status >= 400) throw new Error(`${method} ${path} ${r.status} ${JSON.stringify(j)}`);
  return j;
}
