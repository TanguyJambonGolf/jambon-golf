// Service worker : sert uniquement à recevoir les notifications (aucun cache, l'appli reste toujours à jour).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  // Son : notification jamais silencieuse, renotify pour que même une notification de même tag sonne et vibre
  const tag = d.tag || 'jambon';
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Jambon Golf', {
      body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', tag, renotify: true, silent: false, vibrate: [200, 100, 200], data: { url: d.url || self.registration.scope },
    }),
    // appli ouverte au premier plan : elle joue un bip (le système n'en joue pas toujours)
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => list.forEach(c => c.postMessage({ type: 'push-sound' }))),
  ]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow(url);
  }));
});
