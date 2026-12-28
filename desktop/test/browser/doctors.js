// What the first clinicians asked for: the why, a low score that isn't an all-clear, darker skin, next steps, notes
// that stay out of the score, the picture for the chart, the patient's page, and the feedback form.
const fs = require('fs'), L = require('./lib.js');
(async () => {
  const srv = await L.serve(), b = await L.chromium.launch();
  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: { width: 1280, height: 900 } }), p = await ctx.newPage(); ctx.setDefaultTimeout(12000);
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
  await p.addInitScript(() => { window.print = () => { window.__printed = document.body.className; }; });
  await L.setup(p, srv.url);
  const scores = () => p.locator('#r-bars .v').allInnerTexts().then(t => t.join('/')), next = () => L.next(p);
  const open = async () => { await L.go(p, '#/home'); await p.locator('#v-home').waitFor(); await L.go(p, '#/new'); await p.locator('#v-new').waitFor(); };

  // a harmless spot: routine, with a warning, and notes that change nothing
  await open(); L.check('the photo guide is open the first time', await p.locator('.guide-steps').isVisible());
  await L.photo(p, '3099700'); L.check('and makes way for the photo', !(await p.locator('.guide-steps').isVisible()));
  await next(); await p.fill('#c-age', '30'); await p.selectOption('#c-sex', 'female'); await p.selectOption('#c-site', 'anterior torso'); await p.selectOption('#c-mole', 'no'); await p.fill('#c-size', '8'); await next(); await L.choose(p, 'first', 'routine'); await next(); await p.locator('#result').waitFor({ timeout: 60000 });
  const plain = await scores();
  L.check('routine comes with a warning', /^Routine/.test(await p.innerText('#r-word')) && await p.locator('#r-benign').isVisible(), await p.innerText('#r-word'));
  L.check('no notes, no skin warning', !(await p.locator('#r-notes').isVisible()) && !(await p.locator('#r-skin').isVisible()));
  await p.click('#back'); await p.click('#back'); for (const k of ['family_history', 'sun_exposure', 'cream']) await p.selectOption(`#c-${k}`, 'yes'); await next(); await next(); await p.locator('#result').waitFor();
  L.check('the notes leave the scores alone', await scores() === plain, [plain, await scores()]);
  L.check('and are shown as not counted', /don't count them/.test(await p.innerText('#r-notes')) && /cream/.test(await p.innerText('#r-notes')), await p.innerText('#r-notes'));

  // the same spot with skin type V
  await p.click('#back'); await p.click('#back'); await p.selectOption('#c-skin', '5'); L.check('choosing V says it is a note', await p.locator('#c-skin-note').isVisible()); await next(); await next(); await p.locator('#result').waitFor({ timeout: 60000 }); await p.waitForFunction(() => document.querySelectorAll('#r-steps li').length > 2);
  L.check('type V: says how little data there is, and that it was left out', /Only 7 of those/.test(await p.innerText('#r-skin')) && /left out of these scores/.test(await p.innerText('#r-skin')), await p.innerText('#r-skin'));
  L.check('and the scores stay the same', await scores() === plain, [plain, await scores()]);
  L.check('the why says so, and no step claims it', /The skin type was left out/.test(await p.innerText('#r-why')) && !/Skin type/.test(await p.innerText('#r-steps')), await p.innerText('#r-why'));

  // next step
  await next(); await L.choose(p, 'final', 'routine'); const pickNext = v => p.click(`label.choice:has(input[name="next"][value="${v}"])`);
  await pickNext('biopsy'); L.check('no date for a biopsy', !(await p.locator('#c-recheck-row').isVisible())); await p.click('#c-next-clear'); L.check('it can be cleared', !(await p.locator('input[name="next"]:checked').count()));
  await pickNext('watch'); L.check('watching a routine spot needs no warning', !(await p.locator('#c-watch-warn').isVisible())); await L.choose(p, 'final', 'review'); L.check('watching a spot you chose to refer does', /Watching it instead can delay/.test(await p.innerText('#c-watch-warn'))); await L.choose(p, 'final', 'routine');
  await next(); L.check('watching needs a date', /Set the date/.test(await p.innerText('#e-5'))); await p.fill('#c-recheck', '2020-01-01'); await next(); L.check('a past date is refused', /after today/.test(await p.innerText('#e-5')));
  await p.click('.recheck .chip[data-months="3"]'); await next(); await p.locator('#saved').waitFor(); const id = await p.innerText('#saved-id');
  L.check('the recheck date is repeated', /^Recheck by .*20\d\d\. /.test(await p.innerText('#saved-next')), await p.innerText('#saved-next'));

  // the picture, the patient's page, the note
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#saved-picture')]), bytes = fs.readFileSync(await file.path());
  L.check('the picture is a JPEG named for the case', file.suggestedFilename() === `nevio-${id}.jpg` && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.length > 50000, [file.suggestedFilename(), bytes.length]);
  await p.click('#saved-patient'); await p.emulateMedia({ media: 'print' }); L.check('the patient page prints alone, with the date', await p.locator('#handout').isVisible() && !(await p.locator('.shell').isVisible()) && !(await p.locator('#note').isVisible()) && /20\d\d/.test(await p.innerText('#ho-date')) && await p.evaluate(() => window.__printed) === 'print-handout');
  L.check('and fits one sheet', (await p.pdf({ format: 'Letter', margin: { top: '0.5in', bottom: '0.5in', left: '0.6in', right: '0.6in' } })).toString('latin1').match(/\/Type\s*\/Page\b/g).length === 1);
  await p.evaluate(() => dispatchEvent(new Event('afterprint'))); await p.emulateMedia({ media: 'screen' });

  // the case, home, and changing the plan
  await L.go(p, '#/case/' + id); await p.locator('#v-case').waitFor(); const facts = await p.innerText('#case-facts');
  L.check('the case keeps the next step and the notes', /Watch it, recheck by/.test(facts) && /Skin type: V; Family history of melanoma: yes; .*Not used in the score/s.test(facts) && !/Fitzpatrick/.test(facts), facts);
  await L.go(p, '#/home'); await p.locator('#v-home').waitFor(); L.check('home shows the recheck', /Recheck by/.test(await p.innerText('#h-waiting')), await p.innerText('#h-waiting'));
  await p.evaluate(id => new Promise(d => { const r = indexedDB.open('nevio-pilot'); r.onsuccess = () => { const t = r.result.transaction('cases', 'readwrite'), s = t.objectStore('cases'), g = s.get(id); g.onsuccess = () => s.put({ ...g.result, recheck: '2026-01-02' }); t.oncomplete = () => { r.result.close(); d(); }; }; }), id);
  await L.go(p, '#/data'); await L.go(p, '#/home'); await p.locator('.waiting .due').waitFor(); L.check('and says when it is overdue', /Recheck was due January 2, 2026/.test(await p.innerText('#h-waiting')), await p.innerText('#h-waiting'));
  await L.go(p, '#/case/' + id); await p.locator('#v-case').waitFor(); await p.selectOption('#o-next', 'biopsy'); await p.click('#outcome-form button[type="submit"]'); await p.waitForFunction(() => /^Saved/.test(document.querySelector('#o-status').textContent));
  L.check('the plan can change', /Next step: Biopsy here/.test(await p.innerText('#case-timeline')));

  // the guide stays shut once closed, and feedback needs every choice
  await open(); await p.click('#guide summary'); await p.waitForTimeout(200); await open(); L.check('the guide stays closed once closed', !(await p.locator('.guide-steps').isVisible()));
  await L.go(p, '#/feedback'); await p.locator('#v-feedback').waitFor(); await p.click('#fb-copy'); L.check('feedback asks for what is missing', /Your role/.test(await p.innerText('#fb-error')));
  for (const k of ['role', 'field', 'years', 'scope']) await p.selectOption(`#fb-${k}`, { index: 1 }); for (const [k, v] of [['easy', 4], ['trust', 2], ['use', 'maybe']]) await p.click(`label:has(input[name="fb-${k}"][value="${v}"])`);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']); await p.fill('#fb-missing', 'Family history'); await p.click('#fb-copy'); await p.waitForFunction(() => /^Copied/.test(document.querySelector('#fb-status').textContent)); const text = await p.evaluate(() => navigator.clipboard.readText());
  L.check('the answers are copied, all of them', /form 1\nYour role: Physician\n/.test(text) && /trust the result\? 2\n/.test(text) && /Maybe/.test(text) && /Family history\nSite S01, app /.test(text), text);
  L.check('no page errors', !errors.length, errors);
  await b.close(); srv.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n').slice(0, 3).join(' ')); process.exit(1); });
