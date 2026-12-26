/* 앱처럼 빨리 열리고, 인터넷이 없어도 열리게 한다. 화면은 늘 새것을 먼저 받고, 안 되면 저장해 둔 것을 쓴다 */
const C = 'chess-4', FIXED = ['sf.js', 'sf.wasm', 'icon-180.png', 'icon-512.png', 'app.webmanifest'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', ...FIXED]))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('chess-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), scope = new URL(registration.scope), font = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || !font && (u.origin !== scope.origin || u.pathname.includes('/api/'))) return;
  const keep = r => { if (r.ok || r.type === 'opaque') { const x = r.clone(); caches.open(C).then(c => c.put(e.request.mode === 'navigate' ? './' : e.request, x)); } return r; };
  if (e.request.mode === 'navigate' && u.pathname !== scope.pathname && !u.pathname.endsWith('/index.html')) return; // 안내 글은 늘 새로 받는다
  if (e.request.mode === 'navigate') return e.respondWith(Promise.race([fetch(e.request).then(keep), new Promise((_, no) => setTimeout(no, 4000))]).catch(() => caches.match('./').then(r => r || fetch(e.request))));
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(keep)));
});
/* 푸시 알림. 아이폰은 받을 때마다 꼭 하나를 띄워야 한다. 같은 판의 알림은 새것으로 바뀐다 */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(Promise.all([registration.showNotification(d.title || '체스', { body: d.body || '확인해 주세요.', tag: d.tag || 'chess', renotify: true, icon: 'icon-512.png', badge: 'icon-180.png', data: { url: /^#[a-z0-9-]*$/.test(d.url || '') ? d.url : '' } }), navigator.setAppBadge?.(1)?.catch?.(() => {})]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const u = e.notification.data?.url || '';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async L => { const c = L.find(x => x.url.startsWith(registration.scope)); if (!c) return clients.openWindow('./' + u); c.postMessage({ go: u }); return c.focus().catch(() => {}); }));
});
