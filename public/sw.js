// Service worker de Alimsa Soporte: permite instalar la app y recibir notificaciones
const VERSION = 'alimsa-v14';
const BASE = ['/', '/index.html', '/styles.css', '/app.js', '/qr.js', '/categorias.js', '/auditoria.js', '/manifest.webmanifest', '/icono2.svg', '/icono2-192.png', '/icono2-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Los datos (/api) siempre van al servidor; la interfaz usa la red y, si no hay, la copia guardada
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('/index.html')))
  );
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { d = { texto: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Alimsa Soporte', {
    body: d.texto || '', icon: '/icono2-192.png', badge: '/icono2-badge.png',
    tag: d.caso || undefined, renotify: !!d.caso, data: { url: d.caso ? '/#caso=' + encodeURIComponent(d.caso) : '/' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data && e.notification.data.url || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ('focus' in c) { c.postMessage({ abrir: url }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
