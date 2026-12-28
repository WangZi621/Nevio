// Offline support for the Nevio pilot app. Everything the app needs, the model and its runtime
// included (about 35 MB), is cached when the app is first opened, so later visits and every case work
// without internet. Nothing is ever sent from here: this worker only reads files from this site.
//
// Change VERSION when any app file changes, so devices pick up the new files. The model cache has its
// own name and only changes when the model does.
const VERSION = 'nevio-pilot-2026-12-28a';
const MODEL_CACHE = 'nevio-pilot-model-v3';
const PHOTO_CACHE = 'nevio-pilot-photos-a'; // a new set of photos needs a new name
const SESSION_CACHE = 'nevio-pilot-session', SIGNED_IN = '/app/__signed-in', OFFLINE_DAYS = 30;
const markSignedIn = async () => (await caches.open(SESSION_CACHE)).put(SIGNED_IN, new Response(String(Date.now())));
const SHELL = [
  '/app/', '/app/index.html', '/app/app.css', '/app/app.js', '/app/config.js', '/app/ui.js', '/app/state.js', '/app/store.js', '/app/records.js', '/app/stats.js',
  '/app/home.js', '/app/new-case.js', '/app/cases.js', '/app/results.js', '/app/data.js', '/app/note.js', '/app/scope.js', '/app/camera.js', '/app/quality.js', '/app/body.js',
  '/app/photo-test.js', '/app/photo-stats.js', '/app/photo-set.js', '/app/engine.js', '/app/engine-core.js', '/app/engine-worker.js', '/app/insight.js', '/app/explain.js', '/app/feedback.js', '/app/network.js',
  '/img/art/sky-ground.webp', '/img/art/boudin-sky-1600.webp', '/img/art/shen-clouds-1600.webp',
  '/app/manifest.webmanifest', '/img/pwa-192.png', '/img/pwa-512.png', '/img/pwa-maskable-512.png',
  '/assets/nevio-model.js', '/assets/fonts/host-grotesk-latin.woff2', '/assets/fonts/host-grotesk-latin-ext.woff2',
  '/img/mark.svg', '/img/demo/ISIC_5700648.jpg', '/img/specimens/ISIC_1464567.webp',
];
// The photo test's photos: fetched when someone opens the test, not on every device. Written by tools/photo-test.
const PHOTOS = [
  '/app/photos/p1.webp', '/app/photos/p2.webp', '/app/photos/a01.webp', '/app/photos/a02.webp', '/app/photos/a03.webp', '/app/photos/a04.webp', '/app/photos/a05.webp', '/app/photos/a06.webp',
  '/app/photos/a07.webp', '/app/photos/a08.webp', '/app/photos/a09.webp', '/app/photos/a10.webp', '/app/photos/a11.webp', '/app/photos/a12.webp', '/app/photos/a13.webp', '/app/photos/a14.webp',
  '/app/photos/a15.webp', '/app/photos/a16.webp', '/app/photos/a17.webp', '/app/photos/a18.webp', '/app/photos/a19.webp', '/app/photos/a20.webp', '/app/photos/a21.webp', '/app/photos/a22.webp',
  '/app/photos/a23.webp', '/app/photos/a24.webp', '/app/photos/a25.webp', '/app/photos/a26.webp', '/app/photos/a27.webp', '/app/photos/a28.webp', '/app/photos/a29.webp', '/app/photos/a30.webp',
  '/app/photos/a31.webp', '/app/photos/a32.webp', '/app/photos/a33.webp', '/app/photos/a34.webp', '/app/photos/a35.webp', '/app/photos/a36.webp', '/app/photos/a37.webp', '/app/photos/a38.webp',
  '/app/photos/a39.webp', '/app/photos/a40.webp',
];
const MODEL = ['/assets/model/nevio-research-v3.onnx', '/assets/ort/ort.wasm.min.mjs', '/assets/ort/ort-wasm-simd-threaded.mjs', '/assets/ort/ort-wasm-simd-threaded.wasm'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Each file on its own. On a first install a missed one is fetched later; an update that misses any file
    // gives up, so the old, complete copy stays for offline use (online, files come from the network anyway).
    const shell = await caches.open(VERSION);
    let got = 0;
    await Promise.all(SHELL.map(async u => {
      try { const res = await fetch(new Request(u, { cache: 'reload', credentials: 'include' })); if (res.ok && res.type === 'basic' && !res.redirected) { await shell.put(u, res); got++; } } catch (e) { /* next time */ }
    }));
    if (got === SHELL.length) await markSignedIn(); // every file came through Access, so this device is signed in now
    else if ((await caches.keys()).some(k => k !== VERSION && k !== MODEL_CACHE && k !== PHOTO_CACHE && k !== SESSION_CACHE && k.startsWith('nevio-pilot'))) {
      await caches.delete(VERSION);
      throw new Error('The update did not finish downloading.');
    }
    const model = await caches.open(MODEL_CACHE);
    for (const u of MODEL) { try { if (!(await model.match(u))) await model.add(new Request(u, { cache: 'reload' })); } catch (e) { /* fetched again when the app asks for it */ } }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== MODEL_CACHE && k !== PHOTO_CACHE && k !== SESSION_CACHE && k.startsWith('nevio-pilot')) await caches.delete(k);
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
        if (res.status >= 500) throw new Error('server'); // the site is having trouble: use the cached app
        if (res.ok && res.type === 'basic') {
          // only the app's own page: opening another file here must not replace it
          if (/^\/app\/(index\.html)?$/.test(url.pathname) && (res.headers.get('content-type') || '').includes('text/html')) await shell.put('/app/index.html', res.clone());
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
  // The model and its runtime (35 MB, named by version) and the photo test's photos: cache first.
  if (MODEL.includes(url.pathname) || PHOTOS.includes(url.pathname)) {
    event.respondWith((async () => {
      const cached = await caches.match(req, { ignoreSearch: true });
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic' && !res.redirected) (await caches.open(MODEL.includes(url.pathname) ? MODEL_CACHE : PHOTO_CACHE)).put(req, res.clone());
      return res;
    })());
    return;
  }
  // The app's own small files: the network first, so a device never runs an old version while online;
  // the cached copy when offline (or when the network takes more than 4 seconds).
  event.respondWith((async () => {
    try {
      const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
      if (res.ok && res.type === 'basic' && !res.redirected && SHELL.includes(url.pathname)) (await caches.open(VERSION)).put(url.pathname, res.clone());
      return res;
    } catch (e) {
      const cached = await caches.match(req, { ignoreSearch: true });
      if (cached) return cached;
      return fetch(req);
    }
  })());
});
