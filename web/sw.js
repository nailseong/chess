/* 앱처럼 빨리 열리고, 인터넷이 없어도 열리게 한다. 저장해 둔 화면으로 바로 열고, 새 버전은 뒤에서 받아 둔다 */
const C = 'chess-7', HEAVY = ['sf.js', 'sf.wasm'], FIXED = ['knight-180.png', 'knight-192.png', 'knight-512.png', 'badge.png', 'app.webmanifest', 'home-lt.png', 'home-dk.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil((async () => {
  const c = await caches.open(C); await c.addAll(['./', ...FIXED]);
  for (const w of 'wb') for (const t of '123456') { const f = `p3/${w}${t}.png`, old = await caches.match(f); if (old) await c.put(f, old); } // 입체 기물은 쓰던 사람 것만 옮긴다
  for (const f of HEAVY) { const old = await caches.match(f); old ? await c.put(f, old) : await c.add(f); } // 엔진은 바뀌지 않았으면 다시 받지 않는다. 바꿀 때는 파일 이름을 바꾼다
})()); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('chess-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), scope = new URL(registration.scope), font = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || !font && (u.origin !== scope.origin || u.pathname.includes('/api/'))) return;
  const keep = r => { if (r.ok || r.type === 'opaque') { const x = r.clone(); caches.open(C).then(c => c.put(e.request.mode === 'navigate' ? './' : e.request, x)); } return r; };
  if (e.request.mode === 'navigate' && u.pathname !== scope.pathname && !u.pathname.endsWith('/index.html')) return; // 안내 글은 늘 새로 받는다
  if (e.request.mode === 'navigate') return e.respondWith((async () => {
    const c = await caches.open(C), old = await c.match('./'), got = fetch('./', { cache: 'no-cache' }).then(async r => {
      if (!r.ok) return r; const now = r.clone(), tag = x => x.headers.get('etag') || '';
      if (old && (tag(old) && tag(old) === tag(r) || await old.clone().text() === await r.clone().text())) return r;
      await c.put('./', now); if (old) (await clients.get(e.resultingClientId))?.postMessage({ fresh: 1 }); return r;
    });
    if (!old) return got; e.waitUntil(got.catch(() => {})); return old.clone();
  })());
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(keep)));
});
/* 푸시 알림. 아이폰은 받을 때마다 꼭 하나를 띄워야 한다. 같은 판의 알림은 새것으로 바뀐다 */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(Promise.all([registration.showNotification(d.title || '체스', { body: d.body || '확인해 주세요.', tag: d.tag || 'chess', renotify: true, icon: 'knight-512.png', badge: 'badge.png', data: { url: /^#[a-z0-9-]*$/.test(d.url || '') ? d.url : '' } }), navigator.setAppBadge?.(1)?.catch?.(() => {})]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const u = e.notification.data?.url || '';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async L => { const c = L.find(x => x.url.startsWith(registration.scope)); if (!c) return clients.openWindow('./' + u); c.postMessage({ go: u }); return c.focus().catch(() => {}); }));
});
