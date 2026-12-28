/**
 * 现场端 Service Worker
 *
 * 只做两件事，刻意不做第三件：
 *  1. 应用壳离线可用：断网打开不白屏（现场经常无信号）
 *  2. 静态资源 stale-while-revalidate：图标/字体先给旧的，后台再更新
 *  3. 业务接口一律不缓存：离线数据由前端 localStorage 队列负责，
 *     SW 再缓存一份 API 响应会出现"页面显示 27 条、服务端其实 25 条"的对不上
 */
const VERSION = 'lims-pwa-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 接口不缓存：离线读写靠页面自己的队列 + 幂等键
  if (url.pathname.startsWith('/api/')) return;

  // 页面导航：network first，断网回壳
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('/', copy)).catch(() => undefined);
          return res;
        })
        .catch(() => caches.match('/').then((hit) => hit ?? caches.match('/index.html'))),
    );
    return;
  }

  // 静态资源：先给缓存，同时后台更新
  event.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => hit);
      return hit ?? net;
    }),
  );
});
