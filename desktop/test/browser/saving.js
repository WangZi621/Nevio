// Case numbers: saving keeps working after an export, a change of site, or a counter left behind.
const L = require('./lib.js');
(async () => {
  const srv = await L.serve(), b = await L.chromium.launch();
  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true }), p = await ctx.newPage(); let asked = 0, accept = true; ctx.setDefaultTimeout(12000);
  p.on('dialog', d => { asked++; accept ? d.accept() : d.dismiss(); });
  await L.setup(p, srv.url);
  L.check('first case saves', /-0001$/.test(await L.record(p)));
  await L.go(p, '#/data'); await p.click('#d-export'); await p.waitForTimeout(300);
  L.check('saves after an export', /-0002$/.test(await L.record(p)));
  // setup again with another site, then back
  for (const s of ['S02', 'S01']) { await L.go(p, '#/setup'); await p.fill('#s-site', s); await p.check('#s-understand'); await p.click('#setup-form button[type="submit"]'); await p.locator('#v-home').waitFor(); }
  L.check('saves after changing site and back', /^S01-.*-0003$/.test(await L.record(p)));
  // a device the old bug already left stuck: counter behind its cases
  await p.evaluate(() => new Promise(d => { const r = indexedDB.open('nevio-pilot'); r.onsuccess = () => { const t = r.result.transaction('meta', 'readwrite'), m = t.objectStore('meta'), g = m.get('settings'); g.onsuccess = () => m.put({ ...g.result, seq: 0 }); t.oncomplete = () => { r.result.close(); d(); }; }; }));
  await p.reload(); await p.locator('#v-new').waitFor();
  L.check('a device already stuck recovers', /-0004$/.test(await L.record(p)));
  await b.close(); srv.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n')[0]); process.exit(1); });
