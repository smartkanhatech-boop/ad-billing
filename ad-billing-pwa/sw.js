/* AD Billing Pro service worker: offline use and reminder notifications.
   Built by Smart Kanha Tech. Bump CACHE when you change any app file. */
importScripts('remind.js');

const CACHE = 'adb-shell-v3';
const RCACHE = 'adb-remind'; // reminder facts published by the page; kept across updates
const SHELL = [
  './', 'index.html', 'styles.css', 'config.js', 'remind.js', 'core.js', 'pdf.js', 'ui1.js', 'sahayak-nlp.js', 'sahayak-skills.js', 'sahayak-ui.js', 'ui2.js',
  'manifest.webmanifest', 'Logo.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'lib/jspdf.umd.min.js', 'lib/jspdf.plugin.autotable.min.js', 'lib/chart.umd.js', 'lib/xlsx.full.min.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== RCACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Google APIs etc. always go to the network
  // network first so updates show up; the cache is the offline fallback
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : undefined)))
  );
});

/* ---- reminders: at most one notification a day, and only if something needs action ---- */
async function checkAndNotify(force) {
  const c = await caches.open(RCACHE);
  const fr = await c.match('facts.json');
  if (!fr) return 'no facts';
  const facts = await fr.json();
  if (!facts.notify) return 'off';
  const day = Remind.today();
  if (!force) { const lr = await c.match('last.txt'); if (lr && (await lr.text()) === day) return 'already'; }
  const items = Remind.compute(facts, day);
  if (!items.length) return 'none';
  const lines = items.slice(0, 3).map(i => `${i.client}: ${i.text}`);
  if (items.length > 3) lines.push(`and ${items.length - 3} more`);
  await self.registration.showNotification(`AD Billing Pro: ${items.length} reminder${items.length === 1 ? '' : 's'}`, {
    body: lines.join('\n'), tag: 'adb-reminders', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { go: 'reminders' }
  });
  await c.put('last.txt', new Response(day));
  return 'shown ' + items.length;
}
self.addEventListener('message', e => { if (e.data && e.data.type === 'check') e.waitUntil(checkAndNotify(!!e.data.force)); });
self.addEventListener('periodicsync', e => { if (e.tag === 'adb-daily') e.waitUntil(checkAndNotify(false)); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ go: 'reminders' }); return c.focus(); } }
    return self.clients.openWindow('./index.html#/reminders');
  }));
});
