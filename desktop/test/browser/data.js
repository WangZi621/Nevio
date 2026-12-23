// Leaving a case, erasing with two windows open, and restoring an edited backup.
const L = require('./lib.js');
(async () => {
  const srv = await L.serve(), b = await L.chromium.launch();
  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true }), p = await ctx.newPage(); let asked = 0, accept = true; ctx.setDefaultTimeout(12000);
  p.on('dialog', d => { asked++; accept ? d.accept() : d.dismiss(); });
  await L.setup(p, srv.url);
  // Back from a real case into practice asks
  await L.go(p, '#/practice'); await p.locator('#preview').waitFor(); await L.go(p, '#/new'); await L.photo(p); asked = 0; accept = false; await p.goBack(); await p.waitForTimeout(400);
  L.check('Back into practice asks before losing a case', asked === 1 && await p.locator('#preview').isVisible() && await p.locator('#practice-note').isHidden(), { asked }); accept = true;
  const q = await ctx.newPage();
  // erase with a second window open
  await L.go(p, '#/data'); await p.locator('#v-data').waitFor(); await q.goto(srv.url + '#/cases'); await q.locator('#v-cases').waitFor();
  await p.click('#d-erase'); await p.click('#d-erase-yes'); await p.locator('#v-setup').waitFor(); await q.locator('#v-setup').waitFor({ timeout: 8000 }).catch(() => {});
  L.check('erase reaches the second window', await q.locator('#v-setup').isVisible());
  // hostile backup
  await L.setup(p, srv.url);
  const ok = { case_id: 'S01-KV-0009', site: 'S01', device: 'KV', created: '2026-12-22T20:00:00.000Z', nevio_suggestion: 'urgent', clinician_first: 'review', clinician_final: 'urgent', nevio_melanoma: .8, nevio_other: .1, nevio_benign: .1 };
  const bad = [{ ...ok, clinician: 'Jane Doe', photo: 'data:x', sex: '<img src=x onerror=alert(1)>' }, { ...ok, case_id: 'S01-KV-0010', clinician_final: { toString: 1 }, created: 'x' }, { ...ok, case_id: 'S01-KV-0011', nevio_suggestion: 'constructor' }];
  await L.go(p, '#/data'); await p.setInputFiles('#d-restore', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'nevio-pilot-backup', version: 1, settings: { site: 'S01', device: 'KV', seq: 999999 }, cases: bad })) });
  await p.waitForFunction(() => /Restored/.test(document.querySelector('#d-status').textContent)); const st = await p.innerText('#d-status');
  await L.go(p, '#/cases'); await p.locator('#cases-body tr').first().waitFor(); const [dl] = await Promise.all([p.waitForEvent('download'), (async () => { await L.go(p, '#/data'); await p.click('#d-export'); })()]);
  const csv = require('fs').readFileSync(await dl.path(), 'utf8');
  L.check('edited backup: no name reaches the export, app still works', /Restored 2 cases; 1/.test(st) && !/Jane|data:x|img/.test(csv) && /-0011$/.test(await L.record(p)), { st });
  await b.close(); srv.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n')[0]); process.exit(1); });
