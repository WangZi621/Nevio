// The public demo: the same rule for skin type as the app. Types V and VI are said to be left out, and are.
const L = require('./lib.js');
(async () => {
  const srv = await L.serve(), b = await L.chromium.launch(), p = await (await b.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } })).newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.goto(srv.url.replace('/app/', '/demo.html')); await p.locator('#d-samples button').nth(4).click(); // a benign lesion that type VI used to send to 95% melanoma
  const run = async skin => { await p.selectOption('#d-skin', skin); await p.click('#d-run'); await p.waitForTimeout(300); await p.waitForFunction(() => !document.querySelector('#d-run').disabled && !document.querySelector('#d-result').hidden, null, { timeout: 60000 }); const at = '.d-run[data-slot="details"]'; return [...await p.locator(`${at} .v`).allInnerTexts(), await p.innerText(`${at} .t`)].join(' '); };
  const blank = await run(''); L.check('no note without a skin type', !(await p.locator('#d-skin-note').isVisible())); L.check('scores come back', /\d%/.test(blank), blank);
  for (const s of ['5', '6']) { const got = await run(s); L.check(`type ${s} leaves the scores alone`, got === blank, [blank, got]); L.check('and says why', await p.locator('#d-skin-note').isVisible()); }
  L.check('type I is still scored', !!blank && (await run('1')) !== blank); L.check('and has no note', !(await p.locator('#d-skin-note').isVisible()));
  L.check('no errors on the page', !errors.length, errors);
  await b.close(); srv.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n').slice(0, 2).join(' ')); process.exit(1); });
