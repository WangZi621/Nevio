// Scoring in the background, photos taken without a dermatoscope, and browsers that cannot start a worker.
const L = require('./lib.js');
(async () => {
  const srv = await L.serve(), b = await L.chromium.launch(), ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 1180, height: 860 } }); ctx.setDefaultTimeout(20000);
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('dialog', d => d.accept());
  await p.addInitScript(() => { window.__long = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long = Math.max(window.__long, e.duration); }).observe({ entryTypes: ['longtask'] }); });
  await L.setup(p, srv.url); await L.go(p, '#/new'); await L.photo(p); await p.waitForTimeout(3500); L.check('a worker is running', p.workers().length === 1, p.workers().length);
  await p.click('#next'); await p.fill('#c-age', '65'); await p.selectOption('#c-sex', 'female'); await p.selectOption('#c-site', 'head/neck'); await p.selectOption('#c-mole', 'yes'); await p.click('#next');
  await p.evaluate(() => { window.__long = 0; }); await p.waitForTimeout(4000); L.check('nothing shown before the clinician decides', await p.locator('#result').isHidden());
  await L.choose(p, 'first', 'review'); const t = Date.now(); await p.click('#next'); await p.locator('#result').waitFor(); const wait = Date.now() - t; L.check(`result ready when they get there (${wait} ms)`, wait < 400, wait);
  await p.locator('#r-steps li').nth(3).waitFor(); const long = await p.evaluate(() => window.__long); L.check(`page never blocked by scoring (longest pause ${Math.round(long)} ms)`, long < 250, long);
  L.check('same numbers', /82%/.test(await p.innerText('#r-bars .bar-row[data-k="0"] .v')) && /6%[\s\S]*74%[\s\S]*72%[\s\S]*82%/.test(await p.innerText('#r-steps')), await p.innerText('#r-steps')); L.check('no camera warning on a dermatoscope photo', await p.locator('#r-scope').isHidden());
  // change a detail: a new score, not the old one
  await p.click('#back'); await p.click('#back'); await p.selectOption('#c-mole', 'no'); await p.click('#next'); await p.click('#next'); await p.locator('#result').waitFor(); L.check('changed details give new scores', !/82%/.test(await p.innerText('#r-bars .bar-row[data-k="0"] .v')), await p.innerText('#r-bars .bar-row[data-k="0"] .v'));
  // no dermatoscope: asked, warned, recorded
  await L.go(p, '#/home'); await p.locator('#v-home').waitFor(); await L.go(p, '#/new'); await p.check('#c-consent'); await p.setInputFiles('#c-file', L.IMG + 'ISIC_3099700.jpg'); await p.locator('#preview').waitFor(); await p.click('#next'); L.check('asks how the photo was taken', /through a dermatoscope/.test(await p.innerText('#e-1')), await p.innerText('#e-1'));
  await p.check('input[name="scope"][value="camera"]'); await L.toResult(p, 'routine'); L.check('warns beside the result', await p.locator('#r-scope').isVisible());
  await p.click('#next'); await L.choose(p, 'final', 'routine'); await p.click('#next'); await p.locator('#saved').waitFor(); const id = await p.innerText('#saved-id'); await L.go(p, '#/case/' + id); await p.locator('#v-case').waitFor(); L.check('and keeps it with the case', /Without a dermatoscope/.test(await p.innerText('#case-facts'))); await L.go(p, '#/results'); await p.locator('#v-results').waitFor(); L.check('and counts it apart in Results', /With and without a dermatoscope/.test(await p.innerText('#res-body')));
  L.check('no errors', !errs.length, errs); await ctx.close();
  // a browser with no module workers, and one whose worker dies
  for (const [name, script] of [['no workers at all', () => { delete window.Worker; }], ['a worker that will not start', () => { const W = window.Worker; window.Worker = function (u, o) { return new W('/app/nope.js', o); }; }]]) {
    const c2 = await b.newContext({ serviceWorkers: 'block' }); await c2.addInitScript(script); const q = await c2.newPage(); await L.setup(q, srv.url); await L.go(q, '#/new'); await L.photo(q); await L.toResult(q); L.check(`${name}: scores on the page`, /6%/.test(await q.innerText('#r-bars .bar-row[data-k="0"] .v')), await q.innerText('#r-bars .bar-row[data-k="0"] .v')); await c2.close();
  }
  await b.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n')[0]); process.exit(1); });
