/* Setlist App service worker.
   - The app page is fetched network-first, so a new deploy shows up as soon as you are
     online (no stuck old copies). If you are offline (stage, no signal) it serves the last copy.
   - Icons / manifest / the two CDN libraries are cached so the app opens fully offline.
   - Cloud sync (Supabase) is never touched here; it always goes straight to the network. */
var CACHE = 'setlist-app-v1';
var CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];
var CDN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.39.7/dist/umd/supabase.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // Add one by one so a single failure (e.g. a CDN hiccup) never blocks the install.
    return Promise.all(CORE.map(function (u) { return c.add(u).catch(function () {}); })
      .concat(CDN.map(function (u) { return fetch(u, { mode: 'no-cors' }).then(function (r) { return c.put(u, r); }).catch(function () {}); })));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function isCdnLib(url) { return CDN.indexOf(url) !== -1; }

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // Cached CDN libraries: cache-first (they are version-pinned).
  if (isCdnLib(req.url)) {
    e.respondWith(caches.match(req.url).then(function (hit) {
      return hit || fetch(req).then(function (r) {
        var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(req.url, copy); }); return r;
      });
    }));
    return;
  }

  // Everything else cross-origin (Supabase, fonts, etc.): leave alone.
  if (url.origin !== self.location.origin) return;

  // App files: network-first, fall back to cache when offline.
  e.respondWith(
    fetch(req).then(function (r) {
      if (r && r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return r;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        return hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error());
      });
    })
  );
});
