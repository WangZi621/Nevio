// One case, start to finish: the locked first decision, double clicks, odd numbers, removed cases, broken addresses.
const L = require('./lib.js');
(async () => {
  const srv = await L.serve(), b = await L.chromium.launch();
  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true }), p = await ctx.newPage(); let asked = 0, accept = true; ctx.setDefaultTimeout(12000);
  p.on('dialog', d => { asked++; accept ? d.accept() : d.dismiss(); });
  await L.setup(p, srv.url);
  // the double click on Save
  await L.go(p, '#/home'); await p.locator('#v-home').waitFor(); await L.go(p, '#/new'); await L.photo(p); await L.toResult(p, 'routine');
  // the first decision is locked once Nevio has been seen
  await p.click('#back'); L.check('first decision locked after the result', await p.locator('input[name="first"][value="urgent"]').isDisabled() && await p.locator('#first-locked').isVisible());
  await p.click('#next'); await p.click('#next'); L.check('and the original is kept', /before Nevio: Routine follow-up/.test(await p.innerText('#first-was')), await p.innerText('#first-was'));
  await L.choose(p, 'final', 'urgent'); await p.dblclick('#next'); await p.locator('#saved').waitFor(); await p.waitForTimeout(400);
  L.check('double click saves one case', (await L.count(p)).length === 1, await L.count(p));
  // odd but valid number, and a broken address
  await L.go(p, '#/home'); await p.locator('#v-home').waitFor(); await L.go(p, '#/new'); await L.photo(p); await p.click('#next'); await p.fill('#c-age', '6.5e1'); await p.click('#next'); await L.choose(p, 'first', 'review'); await p.click('#next'); await p.locator('#result').waitFor({ timeout: 60000 });
  await p.click('#next'); await L.choose(p, 'final', 'review'); await p.click('#next'); await p.locator('#saved').waitFor(); const id = await p.innerText('#saved-id');
  await L.go(p, '#/case/' + id); await p.locator('#v-case').waitFor(); L.check('age 6.5e1 is kept as 65', /65 years/.test(await p.innerText('#case-facts')), await p.innerText('#case-facts'));
  // removed in one window, outcome saved in another
  const q = await ctx.newPage(); await q.goto(srv.url + '#/case/' + id); await q.locator('#v-case').waitFor();
  await p.click('#case-delete'); await p.click('#case-delete-yes'); await p.locator('#v-cases').waitFor();
  await q.selectOption('#o-biopsy', 'benign').catch(() => {}); await q.click('#outcome-form button[type="submit"]'); await q.waitForTimeout(300);
  L.check('a removed case stays removed', !(await L.count(p)).includes(id) && /removed/.test(await q.innerText('#o-status')), await q.innerText('#o-status'));
  await L.go(p, '#/case/%E0%A4%A'); await p.waitForTimeout(400); L.check('a broken address opens Cases', await p.locator('#v-cases').isVisible());
  await b.close(); srv.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n')[0]); process.exit(1); });
