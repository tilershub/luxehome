/* Admin app only (scope /admin). Customer records are never stored on the
   phone: pages always come from the network, with a plain note when offline. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;font:17px/1.5 system-ui;background:#f7f3eb;color:#2b322a;padding:20px"><h1 style="font-size:24px">You are offline.</h1><p>Enquiries need an internet connection.</p><p><button onclick="location.reload()" style="font:inherit;padding:12px 20px;border:0;border-radius:8px;background:#5c6b56;color:#fff">Try again</button></p>',
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } })));
});
self.addEventListener('push', (event) => event.waitUntil(self.registration.showNotification('New bathroom enquiry', {
  body: 'Open the app to call or WhatsApp them.', icon: '/admin-app/icon-192.png', tag: 'enquiry', renotify: true, data: '/admin/enquiries?show=new',
})));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(event.notification.data || '/admin/enquiries', self.location.origin).href;
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => new URL(c.url).pathname.startsWith('/admin'));
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    return open.navigate(url).catch(() => self.clients.openWindow(url));
  })());
});
