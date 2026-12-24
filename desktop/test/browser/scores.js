// The eight biopsy-confirmed samples through the app's own upload: the same scores as recorded on the home page.
const L = require('./lib.js');
const SPEC = JSON.parse(require('fs').readFileSync(L.ROOT + '/classic.html', 'utf8').match(/const SPECIMENS = (\{[^;]*\});/)[1]);
(async () => {
  const srv = await L.serve(), b = await L.chromium.launch(), p = await (await b.newContext({ serviceWorkers: 'block' })).newPage(); p.on('dialog', d => d.accept()); await L.setup(p, srv.url);
  for (const [id, r] of Object.entries(SPEC).filter((_, i) => !process.argv[2] || i % 2 === +process.argv[2])) {
    await L.go(p, '#/home'); await p.locator('#v-home').waitFor(); await L.go(p, '#/new'); await p.locator('#v-new').waitFor(); await L.photo(p, id); if (await p.locator('#q-override').isVisible()) await p.check('#q-override');
    await p.click('#next'); const t = r.patient; await p.fill('#c-age', String(t.age)); await p.selectOption('#c-sex', t.sex); await p.selectOption('#c-site', t.site); await p.selectOption('#c-mole', t.melanocytic === 'unsure' ? '' : t.melanocytic); if (t.diameterMm) await p.fill('#c-size', String(t.diameterMm));
    await p.click('#next'); await L.choose(p, 'first', 'review'); await p.click('#next'); await p.locator('#result').waitFor({ timeout: 60000 });
    const got = []; for (const k of [0, 1, 2]) got.push(+(await p.innerText(`#r-bars .bar-row[data-k="${k}"] .v`)).replace('%', '')); const want = r.details.map(v => Math.round(v * 100)), word = await p.innerText('#r-word');
    L.check(`ISIC_${id} ${got.join('/')} ${word}`, got.join() === want.join() && word === r.dt, want);
  }
  await b.close(); srv.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n')[0]); process.exit(1); });
