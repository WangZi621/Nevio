// Updates that lose a file, a site in trouble, and a download that has to be tried again.
const L = require('./lib.js');
(async () => {
  const b = await L.chromium.launch(), next = v => s => s.replace(/const VERSION = '[^']*'/, `const VERSION = 'nevio-pilot-${v}'`);
  const fresh = async srv => { const ctx = await b.newContext(), p = await ctx.newPage(); await L.setup(p, srv.url); await p.waitForFunction(async () => (await caches.match('/assets/ort/ort-wasm-simd-threaded.wasm')) && (await caches.match('/app/app.js')) && navigator.serviceWorker.controller, null, { timeout: 40000 }); return [ctx, p]; };
  await Promise.all([
    (async () => { // an update that loses a file
      const srv = await L.serve(), [ctx, p] = await fresh(srv); srv.rules.edit['/app/sw.js'] = next('test-2'); srv.rules.fail.add('/app/app.js');
      await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('/app/'); await r.update().catch(() => {}); }); await p.waitForTimeout(3000);
      await ctx.setOffline(true); await p.reload(); await p.locator('#v-home').waitFor({ timeout: 8000 }).catch(() => {});
      L.check('half-downloaded update: still opens offline', await p.locator('#v-home').isVisible());
      L.check('and records a case offline', /-0001$/.test(await L.record(p))); await ctx.close(); srv.close();
    })(),
    (async () => { // a clean update, on the saved screen
      const srv = await L.serve(), [ctx, p] = await fresh(srv); await L.record(p); srv.rules.edit['/app/sw.js'] = next('test-3');
      await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('/app/'); await r.update(); }); await p.waitForTimeout(4000);
      L.check('an update leaves the saved screen alone', await p.locator('#saved').isVisible() && (await p.evaluate(() => caches.keys())).includes('nevio-pilot-test-3'), await p.evaluate(() => caches.keys()));
      srv.rules.status['/app/index.html'] = 503; await p.goto(srv.url + '#/home'); await p.reload(); await p.locator('#v-home').waitFor({ timeout: 8000 }).catch(() => {}); L.check('site trouble (503): the cached app opens', await p.locator('#v-home').isVisible());
      delete srv.rules.status['/app/index.html']; await p.goto(srv.url + 'app.css'); await ctx.setOffline(true); await p.goto(srv.url); await p.locator('#v-home').waitFor({ timeout: 8000 }).catch(() => {}); L.check('opening another file does not replace the app', await p.locator('#v-home').isVisible()); await ctx.close(); srv.close();
    })(),
    (async () => { // one runtime file missing
      const srv = await L.serve(); srv.rules.fail.add('/assets/ort/ort-wasm-simd-threaded.wasm'); const ctx = await b.newContext(), p = await ctx.newPage(); await L.setup(p, srv.url);
      await p.waitForFunction(() => caches.match('/assets/model/nevio-research-v3.onnx'), null, { timeout: 40000 }); await L.go(p, '#/help'); await L.go(p, '#/home'); await p.waitForTimeout(500);
      L.check('not called ready while a part is missing', /Getting ready/.test(await p.innerText('#ready')), await p.innerText('#ready'));
      await L.go(p, '#/new'); await L.photo(p); await p.click('#next'); await p.click('#next'); await L.choose(p, 'first', 'review'); await p.click('#next'); await p.locator('#e-4').waitFor({ timeout: 20000 });
      srv.rules.fail.clear(); await p.click('#back'); await p.click('#next'); await p.locator('#result').waitFor({ timeout: 30000 }).catch(() => {}); L.check('a failed download can be tried again', await p.locator('#result').isVisible()); await ctx.close(); srv.close();
    })(),
  ]);
  await b.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n')[0]); process.exit(1); });
