// The photo test, start to finish: practice, the locked first answer, stopping and coming back, the file, and the results.
const L = require('./lib.js');
const fs = require('fs');
(async () => {
  const srv = await L.serve(), b = await L.chromium.launch();
  const ctx = await b.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: { width: 1280, height: 900 } }), p = await ctx.newPage(); ctx.setDefaultTimeout(12000);
  const errors = [], sent = [];
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  p.on('request', r => { if (!r.url().startsWith(srv.url.replace('/app/', '')) && !/^(blob|data):/.test(r.url()) || r.method() !== 'GET') sent.push(r.url()); });
  p.on('dialog', d => d.accept());
  await L.setup(p, srv.url);
  const set = await p.evaluate(async () => { const m = await import('/app/photo-set.js'); return { photos: m.SET.photos, n: m.SET.photos.length }; });
  const tap = async (name, v) => p.locator(`label.scale-cell:has(input[name="${name}"][value="${v}"])`).click();
  const at = text => p.waitForFunction(t => document.querySelector('#pt-count').textContent === t, text);
  const answer = async (mole, first, final) => { await tap('pt-mole', mole); await tap('pt-first', first); await p.click('#pt-show'); await p.locator('#pt-second').waitFor(); if (final) { await tap('pt-final', final); await p.click('#pt-next'); } else await p.click('#pt-keep'); };
  const showing = () => p.evaluate(() => new URL(document.querySelector('#pt-img').src).pathname);
  const shown = () => p.innerText('#pt-count');

  L.check('not offered on Home while it is closed', !(await p.locator('#h-photo-test').isVisible()));
  await L.go(p, '#/help'); await p.click('#v-help a[href="#/photo-test"]'); await p.locator('#pt-start').waitFor();
  L.check('says it is a trial run', await p.locator('#pt-trial').isVisible());
  await p.click('#pt-begin'); L.check('asks for all five', /Answer all five/.test(await p.innerText('#pt-error')));
  for (const [id, v] of [['role', 'physician'], ['field', 'family'], ['years', '5-14'], ['scope', 'never'], ['again', 'no']]) await p.selectOption(`#pt-${id}`, v);
  await p.click('#pt-begin'); await p.locator('#pt-q').waitFor();
  // practice
  L.check('practice first', /Practice 1 of 2/.test(await shown()), await shown());
  await p.click('#pt-show'); L.check('needs both answers', /looks like a mole/.test(await p.innerText('#pt-e1')));
  await answer('yes', 6); await p.locator('#pt-truth').waitFor(); const one = await p.innerText('#pt-truth'); await p.click('#pt-next'); await at('Practice 2 of 2'); await answer('unsure', 2, 2); await p.locator('#pt-truth').waitFor(); const two = await p.innerText('#pt-truth'); await p.dblclick('#pt-next'); await p.waitForTimeout(200);
  L.check('practice says when Nevio is right and wrong', /right this time/.test(one) && /wrong this time/.test(two), { one, two });
  L.check('then the test', (await shown()) === `Photo 1 of ${set.n}`, await shown());
  // the first photo: the answer matches the set, the first answer is locked, and no truth is shown
  const path1 = await showing(), first = set.photos.find(x => x.file === path1);
  await tap('pt-mole', 'yes'); await tap('pt-first', 2); await p.click('#pt-show'); await p.locator('#pt-second').waitFor();
  const bars = await p.locator('#pt-bars .bar-row .v').allInnerTexts(), want = [0, 2, 1].map(k => `${Math.round(first.yes.scores[k] * 100)}%`);
  L.check("shows Nevio's own scores for that answer", JSON.stringify(bars) === JSON.stringify(want) && (await p.locator('#pt-word').getAttribute('class')).includes(first.yes.level), { bars, want });
  L.check('the first questions are gone, and the photo gives nothing away', !(await p.locator('#pt-first').isVisible()) && !(await p.locator('#pt-truth').isVisible()) && !(await p.content()).includes(first.id));
  await p.click('#pt-next'); L.check('will not go on without a second answer', /keep your answer/.test(await p.innerText('#pt-e2')));
  // closing the window right after seeing Nevio: comes back to the same photo with the first answer still locked
  await p.reload(); await p.locator('#pt-resume').waitFor(); await p.click('#pt-continue'); await p.locator('#pt-second').waitFor();
  L.check('comes back to the same photo, first answer locked', (await showing()) === path1 && /don't refer, fairly sure/.test(await p.innerText('#pt-was')), await p.innerText('#pt-was'));
  await p.dblclick('#pt-keep'); await p.waitForTimeout(200); L.check('a double click answers one photo', (await shown()) === `Photo 2 of ${set.n}`, await shown());
  // stop in the middle, then carry on
  await answer('no', 5, 6); await at(`Photo 3 of ${set.n}`); await p.click('#pt-stop'); await p.locator('#v-home').waitFor(); await L.go(p, '#/photo-test'); await p.locator('#pt-resume').waitFor();
  L.check('stopping keeps the place', /finished 2 of/.test(await p.innerText('#pt-resume-line')), await p.innerText('#pt-resume-line'));
  await p.click('#pt-continue'); await p.locator('#pt-q').waitFor();
  const order = [path1];
  for (let i = 2; i < set.n; i++) { await at(`Photo ${i + 1} of ${set.n}`); order.push(await showing()); await answer(['yes', 'no', 'unsure'][i % 3], (i % 6) + 1, i % 4 ? 0 : 6); }
  await p.locator('#pt-done').waitFor(); L.check('every photo once', new Set(order).size === set.n - 1, order.length);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#pt-save')]), csv = fs.readFileSync(await dl.path(), 'utf8');
  L.check('the file has a row for each photo and no date', csv.trim().split('\r\n').length === set.n + 1 && !/\d{4}-\d{2}-\d{2}/.test(csv) && /,trial,no,20\d\d,/.test(csv), csv.slice(0, 300));
  // results: this device, then five more people's files
  await L.go(p, '#/photo-test/results'); await p.locator('#pt-body .res-section').first().waitFor();
  L.check('trial runs are called that, and one person proves nothing', /Trial runs only/.test(await p.innerText('#pt-body')) && /too few/.test(await p.innerText('#pt-body')));
  const lines = csv.trim().split('\r\n'), id = lines[1].split(',')[0], truth = Object.fromEntries(set.photos.map(x => [x.id, x.truth]));
  const better = n => lines.map((l, i) => { if (!i) return l; const c = l.split(','); c[0] = `R-ZZZZZ${n}`; const bad = truth[c[11]] !== 'benign', odd = (i * 7 + n * 3) % 5 < 2; c[13] = String(bad !== odd ? 5 : 2); c[15] = bad ? '6' : '1'; return c.join(','); }).join('\r\n');
  await p.setInputFiles('#pt-files', [2, 3, 4, 5, 6].map(n => ({ name: `f${n}.csv`, mimeType: 'text/csv', buffer: Buffer.from(better(n)) })));
  await p.waitForFunction(() => /5 files/.test(document.querySelector('#pt-src').textContent));
  const body = await p.innerText('#pt-body'); L.check('five better files: says so, with ranges', /Yes\. These clinicians chose better/.test(body) && / to 1\.00\)/.test(body), body.slice(0, 400));
  await p.setInputFiles('#pt-files', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n<img src=x>,1') }); await p.waitForTimeout(200);
  L.check('a wrong file is refused', /isn't a photo test file/.test(await p.innerText('#pt-files-error')));
  L.check('the test is on this device', id === await p.evaluate(async () => (await (await import('/app/store.js')).allTests())[0].id));
  L.check('nothing was sent anywhere, no errors', !sent.length && !errors.length, { sent, errors });
  await b.close(); srv.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n').slice(0, 3).join(' ')); process.exit(1); });
