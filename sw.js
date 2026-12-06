// Bump the version whenever the app shell changes. Scope isolates GitHub Pages repos.
const PREFIX = 'desk:' + self.registration.scope + ':';
const CACHE = PREFIX + 'v1';
const FONTS = CACHE + ':fonts';
const INDEX = new URL('./index.html', self.registration.scope).href;
// 매니페스트·아이콘은 캐시하지 않아 바뀌면 바로 반영된다(설치 앱은 자체 아이콘을 가진다).
const SHELL = ['./index.html'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE && key !== FONTS) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET') return;
  const local = url.origin === self.location.origin && url.href.startsWith(self.registration.scope);
  // APIs are deliberately not intercepted: last weather/quote lives in localStorage.
  if (local && request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE), cached = await cache.match(INDEX);
      const net = fetch(request, { cache: 'no-cache' }).then(async response => {
        if (!response.ok) throw new Error('navigation ' + response.status);
        // HTML 화면만 오프라인용으로 저장한다(다른 파일을 페이지로 열어도 덮어쓰지 않게).
        if ((response.headers.get('content-type') || '').includes('text/html')) await cache.put(INDEX, response.clone());
        return response;
      });
      if (!cached) return net;
      // 4초 안에 응답이 없으면(와이파이는 되는데 인터넷이 끊긴 경우 등) 저장된 화면으로 연다. 늦게 온 새 버전은 캐시에 남는다.
      event.waitUntil(net.catch(() => {}));
      return Promise.race([net, new Promise(resolve => setTimeout(resolve, 4000, cached))]).catch(() => cached);
    })());
  } else if (url.hostname === 'fonts.googleapis.com' || (url.hostname === 'fonts.gstatic.com' && url.pathname.endsWith('.woff2'))) {
    const fresh = caches.open(FONTS).then(async cache => {
      const response = await fetch(request);
      if (response.ok || response.type === 'opaque') await cache.put(request, response.clone());
      return response;
    });
    event.waitUntil(fresh.catch(() => {}));
    event.respondWith(caches.open(FONTS).then(async cache => (await cache.match(request)) || fresh));
  }
});
