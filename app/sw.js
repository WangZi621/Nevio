// Offline support for the Nevio pilot app. Everything the app needs, the model and its runtime
// included (about 35 MB), is cached when the app is first opened, so later visits and every case work
// without internet. Nothing is ever sent from here: this worker only reads files from this site.
//
// Change VERSION when any app file changes, so devices pick up the new files. The model cache has its
// own name and only changes when the model does.
const VERSION = 'nevio-pilot-2026-12-21g';
const MODEL_CACHE = 'nevio-pilot-model-v3';
const SESSION_CACHE = 'nevio-pilot-session', SIGNED_IN = '/app/__signed-in', OFFLINE_DAYS = 30;
const markSignedIn = async () => (await caches.open(SESSION_CACHE)).put(SIGNED_IN, new Response(String(Date.now())));
const SHELL = [
  '/app/', '/app/index.html', '/app/app.css', '/app/app.js', '/app/store.js', '/app/records.js', '/app/stats.js', '/app/quality.js',
  '/app/manifest.webmanifest', '/app/icons/icon-192.png', '/app/icons/icon-512.png', '/app/icons/icon-maskable-512.png',
  '/assets/nevio-model.js', '/assets/fonts/host-grotesk-latin.woff2', '/assets/fonts/host-grotesk-latin-ext.woff2',
  '/img/mark.svg', '/img/demo/ISIC_5700648.jpg',
];
const MODEL = ['/assets/model/nevio-research-v3.onnx', '/assets/ort/ort.wasm.min.mjs', '/assets/ort/ort-wasm-simd-threaded.mjs', '/assets/ort/ort-wasm-simd-threaded.wasm'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(VERSION);
    await shell.addAll(SHELL.map(u => new Request(u, { cache: 'reload', credentials: 'include' })));
    await markSignedIn(); // the app's files came through Access, so this device is signed in now
    const model = await caches.open(MODEL_CACHE);
    for (const u of MODEL) if (!(await model.match(u))) await model.add(new Request(u, { cache: 'reload' }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== MODEL_CACHE && k !== SESSION_CACHE && k.startsWith('nevio-pilot')) await caches.delete(k);
    await self.clients.claim();
    for (const c of await self.clients.matchAll()) c.postMessage({ type: 'cached' });
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // The app's page. Online, it always comes from the network, so Cloudflare Access can ask for sign-in
  // again when a session has expired or a site's access was removed (its redirect is handed straight
  // to the browser). Offline, the cached copy opens, but only within 30 days of the last signed-in visit,
  // the same as an Access session.
  if (req.mode === 'navigate' && url.pathname.startsWith('/app')) {
    event.respondWith((async () => {
      const shell = await caches.open(VERSION);
      try {
        const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 8000))]);
        if (res.type === 'opaqueredirect' || res.redirected || res.status === 401 || res.status === 403) return res;
        if (res.ok && res.type === 'basic') {
          await shell.put('/app/index.html', res.clone());
          await markSignedIn();
        }
        return res;
      } catch (e) {
        const cached = await shell.match('/app/index.html') || await caches.match('/app/index.html');
        const seen = await caches.match(SIGNED_IN);
        const last = seen ? Number(await seen.text()) : 0;
        if (cached && Date.now() - last < OFFLINE_DAYS * 864e5) return cached;
        return new Response(cached
          ? 'Nevio needs you to sign in again. Connect to the internet and open it again; your cases are still on this device.'
          : 'Nevio is offline and not cached on this device yet. Connect to the internet and open it again.',
          { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }
  // everything else the app uses: cache first, then the network
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    const res = await fetch(req);
    if (res.ok && res.type === 'basic' && MODEL.includes(url.pathname)) (await caches.open(MODEL_CACHE)).put(req, res.clone());
    return res;
  })());
});
