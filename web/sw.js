/* 앱처럼 빨리 열리고, 인터넷이 없어도 열리게 한다. 화면은 늘 새것을 먼저 받고, 안 되면 저장해 둔 것을 쓴다 */
const C = 'chess-2', FIXED = ['sf.js', 'sf.wasm', 'icon-180.png', 'icon-512.png', 'app.webmanifest'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', ...FIXED]))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('chess-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), scope = new URL(registration.scope), font = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || !font && (u.origin !== scope.origin || u.pathname.includes('/api/'))) return;
  const keep = r => { if (r.ok || r.type === 'opaque') { const x = r.clone(); caches.open(C).then(c => c.put(e.request.mode === 'navigate' ? './' : e.request, x)); } return r; };
  if (e.request.mode === 'navigate') return e.respondWith(Promise.race([fetch(e.request).then(keep), new Promise((_, no) => setTimeout(no, 4000))]).catch(() => caches.match('./').then(r => r || fetch(e.request))));
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(keep)));
});
