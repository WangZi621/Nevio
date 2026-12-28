// Runs the desktop app for real: the sign-in gate, the practice case on the bundled model, a camera
// capture saved as a case, reopening with no internet, and signing out. A small local server stands in
// for the Cloudflare Access gate (only an unpackaged app accepts another gate address).
// Linux: xvfb-run -a npm test
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { after, before, test } = require('node:test');
const { _electron } = require('playwright-core');

const desktop = path.join(__dirname, '..');
const dirs = [];
const newProfile = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nevio-')); dirs.push(d); return d; };
let server, port, signedIn = true, portal = false; // signedIn: everyone is let in; otherwise only with the cookie /enter sets
const running = new Set(); // closed hard at the end, so a failed step can't leave the run hanging
const step = (...a) => { if (process.env.NEVIO_TRACE) process.stderr.write(`step ${a.join(' ')}\n`); };

before(async () => {
  server = http.createServer((req, res) => {
    if (portal) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<title>Wi-Fi</title><p>Accept the terms'); }
    if (req.url === '/enter') { res.writeHead(302, { Location: '/app/', 'Set-Cookie': 'in=1; Path=/; Max-Age=86400' }); return res.end(); }
    const known = signedIn || /\bin=1\b/.test(req.headers.cookie || '');
    if (req.url.startsWith('/app/') && !known) { res.writeHead(302, { Location: '/login' }); return res.end(); }
    if (req.url === '/app/app.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(''); }
    // cacheable and compressed, as the real site sends it: signing out must not be answered from that copy
    res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'max-age=600', 'Content-Encoding': 'gzip' });
    res.end(zlib.gzipSync(req.url === '/login' ? '<title>Sign in</title><p>sign in' : '<title>ok</title><script type="module" src="/app/app.js"></script><p>ok'));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  port = server.address().port;
});
after(() => { for (const app of running) app.process().kill('SIGKILL'); server.closeAllConnections(); server.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

// `gate` false points the app at a port nobody is listening on: the same as having no internet.
async function launch(profile, gate = true) {
  const app = await _electron.launch({
    executablePath: require('electron'),
    args: [desktop, `--user-data-dir=${profile}`, '--use-fake-device-for-media-stream', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...process.env, NEVIO_GATE_URL: `http://127.0.0.1:${gate ? port : 9}/app/` },
  });
  running.add(app);
  app.on('close', () => running.delete(app));
  const problems = [];
  app.on('window', page => {
    page.on('pageerror', e => problems.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && page.url().startsWith('nevio:')) problems.push(m.text()); });
  });
  return { app, problems };
}
const windowAt = async (app, prefix) => {
  for (let i = 0; i < 100; i++) {
    const found = app.windows().find(w => w.url().startsWith(prefix));
    if (found) { await found.waitForLoadState('load'); return found; }
    await new Promise(done => setTimeout(done, 100));
  }
  throw new Error(`no window at ${prefix}; open: ${app.windows().map(w => w.url())}`);
};
const signOut = app => app.evaluate(({ dialog, Menu }) => {
  dialog.showMessageBoxSync = () => 1;
  Menu.getApplicationMenu().items.flatMap(i => i.submenu.items).find(i => i.label === 'Sign out').click();
});
const noApp = async app => {
  await new Promise(done => setTimeout(done, 1200)); // long enough for a cached answer to have opened it
  assert.equal(app.windows().some(w => w.url().startsWith('nevio://pilot/app/')), false, 'the app must stay closed');
};
const text = (page, selector) => page.locator(selector).innerText();
const next = async page => { step('next', await page.locator('#steps li.now').innerText()); await page.waitForTimeout(420); await page.locator('#next').click(); }; // the app ignores a double tap
const pick = (page, name, value) => page.locator(`label.choice:has(input[name="${name}"][value="${value}"])`).click();

test('signed in: practice case, a camera case, then offline and sign out', { timeout: 120000 }, async () => {
  signedIn = true;
  const profile = newProfile();
  let { app, problems } = await launch(profile);
  let page = await windowAt(app, 'nevio://pilot/app/');
  await page.locator('#v-setup').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#install').isVisible(), false, 'no install box in the desktop app');

  // nothing can be reached over the network from the app's window
  assert.equal(await page.evaluate(url => fetch(url).then(() => 'reached', () => 'blocked'), `http://127.0.0.1:${port}/app/`), 'blocked');
  problems.length = 0; // the refused request above logs itself

  step('open');
  // the practice case, scored by the bundled model
  await page.evaluate(() => { location.hash = '#/practice'; });
  await page.locator('#c-img').waitFor({ state: 'visible' });
  await next(page); // photo
  await next(page); // details, filled in for the sample
  await pick(page, 'first', 'urgent');
  await next(page);
  await page.locator('#result').waitFor({ state: 'visible', timeout: 90000 });
  assert.equal(await text(page, '#r-word'), 'Refer urgently');
  assert.equal(await text(page, '#r-bars .bar-row[data-k="0"] .v'), '82%');
  assert.match(await text(page, '#r-why'), /Melanoma 6%, other skin cancer 75%, benign 18%: Refer for review/);
  // where the model looked is drawn on the photo, and each detail is a real run of the model
  assert.ok(await page.evaluate(() => document.querySelector('#r-canvas').width > 0));
  await page.locator('#r-steps li').nth(3).waitFor({ timeout: 90000 });
  const steps = (await page.locator('#r-steps li').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
  assert.deepEqual(steps, ['Photo alone 6% Review', 'Looks like a mole: yes 74% Urgent', 'Age 65, female 72% Urgent', 'Head or neck 82% Urgent']);

  // the neural net beside the result: walk down to the outputs with the keyboard; the numbers and pushes are the model's
  await page.locator('#n-canvas').focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
  assert.match(await text(page, '#n-read'), /^Melanoma: 81\.7%\. Its biggest push up came from unit \d+ above \(\+0\.\d+\)\.$/);

  assert.equal(page.workers().length, 1, 'scored in the background');
  step('practice scored');
  // set up, then a real case from the camera. Leaving the unfinished practice case asks first.
  await app.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 1; }); // answer OK
  await page.evaluate(() => { location.hash = '#/setup'; });
  await page.locator('#s-site').fill('S01');
  await page.locator('#setup-form button[type="submit"]').click();
  assert.match(await text(page, '#setup-error'), /Check the box/);
  await page.locator('#s-understand').check();
  await page.locator('#setup-form button[type="submit"]').click();
  await page.locator('#v-home').waitFor({ state: 'visible' });
  await page.waitForFunction(() => /this computer only/.test(document.querySelector('#ready').textContent));
  await page.evaluate(() => { location.hash = '#/new'; });
  await page.locator('#c-consent').check();
  step('camera');
  await page.locator('#c-scope').click();
  await page.waitForFunction(() => document.querySelector('#cam-video').videoWidth > 0);
  await page.locator('#cam-shot').click();
  await page.locator('#preview').waitFor({ state: 'visible' });
  if (await page.locator('#q-override').isVisible()) await page.locator('#q-override').check();
  await next(page);
  await next(page);
  await pick(page, 'first', 'review');
  await next(page);
  await page.locator('#result').waitFor({ state: 'visible', timeout: 90000 });
  await next(page);
  await pick(page, 'final', 'review');
  await next(page);
  await page.locator('#saved').waitFor({ state: 'visible' });
  assert.match(await text(page, '#saved-id'), /^S01-[A-Z0-9]{2}-0001$/);

  // the chart note reaches the clipboard from the app's window
  await page.locator('#saved-copy').click();
  await page.waitForFunction(() => /^Copied/.test(document.querySelector('#saved-copy-status').textContent));
  const clip = await app.evaluate(({ clipboard }) => clipboard.readText());
  assert.match(clip, /TEST ONLY/);
  assert.match(clip, new RegExp(await text(page, '#saved-id')));

  // the picture for the chart saves as a JPEG named for the case
  const saved = path.join(profile, 'picture.jpg');
  await app.evaluate(({ session }, to) => { session.defaultSession.once('will-download', (event, item) => { item.setSavePath(to); globalThis.savedAs = item.getFilename(); item.once('done', (e, state) => { globalThis.savedState = state; }); }); }, saved);
  await page.locator('#saved-picture').click();
  for (let i = 0; i < 50 && !(await app.evaluate(() => globalThis.savedState)); i++) await new Promise(done => setTimeout(done, 100));
  assert.equal(await app.evaluate(() => globalThis.savedState), 'completed');
  assert.match(await app.evaluate(() => globalThis.savedAs), /^nevio-S01-[A-Z]{2}-0001\.jpg$/);
  assert.equal(fs.readFileSync(saved).subarray(0, 2).toString('hex'), 'ffd8');
  assert.equal(fs.readFileSync(saved).includes('Exif'), false, 'nothing from the camera file comes along');

  // the clinic's own photo file, the site picked on the body map
  await page.locator('#saved-new').click();
  await page.locator('#c-consent').check();
  await page.locator('#c-file').setInputFiles(path.join(desktop, '..', 'img', 'demo', 'ISIC_1464567.jpg'));
  await page.locator('#preview').waitFor({ state: 'visible' });
  if (await page.locator('#q-override').isVisible()) await page.locator('#q-override').check();
  await page.locator('input[name="scope"][value="camera"]').check();
  await next(page);
  await page.locator('#bm-front [data-site="anterior torso"]').click({ force: true });
  assert.equal(await page.locator('#c-site').inputValue(), 'anterior torso');
  await page.locator('#c-age').fill('60');
  await next(page);
  await pick(page, 'first', 'routine');
  await next(page);
  await page.locator('#result').waitFor({ state: 'visible', timeout: 90000 });
  assert.match(await text(page, '#r-word'), /^Refer/); // a biopsy-confirmed basal cell carcinoma
  await next(page);
  await pick(page, 'final', 'review');
  await next(page);
  await page.locator('#saved').waitFor({ state: 'visible' });
  assert.match(await text(page, '#saved-id'), /^S01-[A-Z0-9]{2}-0002$/);

  // the feedback form opens an email to us, and only to us
  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = url => { globalThis.opened.push(url); return Promise.resolve(); }; });
  await page.evaluate(() => { location.hash = '#/feedback'; });
  for (const id of ['role', 'field', 'years', 'scope']) await page.locator(`#fb-${id}`).selectOption({ index: 1 });
  for (const [k, v] of [['easy', 4], ['trust', 2], ['use', 'maybe']]) await page.locator(`label:has(input[name="fb-${k}"][value="${v}"])`).click();
  await page.locator('#fb-missing').fill('Body map & zoom');
  await page.evaluate(() => document.querySelector('#fb-form button[type="submit"]').click()); // Playwright's own click would wait for a page that never loads
  await page.evaluate(() => { const a = document.createElement('a'); a.href = 'mailto:someone@example.com?subject=x'; document.body.append(a); a.click(); a.remove(); });
  for (let i = 0; i < 30 && !(await app.evaluate(() => globalThis.opened.length)); i++) await new Promise(done => setTimeout(done, 100));
  await new Promise(done => setTimeout(done, 300));
  const mail = await app.evaluate(() => globalThis.opened);
  assert.equal(mail.length, 1);
  assert.match(decodeURIComponent(mail[0]), /^mailto:hello@nevio\.systems\?subject=Nevio feedback&body=Nevio feedback, form 1\n.*What's missing, or what would you change\? Body map & zoom\nSite S01/s);

  // home lists both as waiting for a result
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.locator('#h-waiting li').nth(1).waitFor();
  assert.equal(await page.locator('#h-checklist li.done').count(), 2); // set up and own photo (the practice case was left unfinished)

  // the monthly export lands in a file
  const out = path.join(profile, 'export.csv');
  await app.evaluate(({ session }, to) => { session.defaultSession.once('will-download', (event, item) => item.setSavePath(to)); }, out);
  await page.evaluate(() => { location.hash = '#/data'; });
  await page.locator('#d-export').click();
  for (let i = 0; i < 50 && !(fs.existsSync(out) && fs.statSync(out).size); i++) await page.waitForTimeout(100);
  assert.match(fs.readFileSync(out, 'utf8'), /S01-[A-Z0-9]{2}-0001/);

  // the photo test's photos are packed into the app
  await page.evaluate(() => { location.hash = '#/photo-test'; });
  for (const [id, v] of [['role', 'physician'], ['field', 'family'], ['years', '5-14'], ['scope', 'never'], ['again', 'no']]) await page.locator(`#pt-${id}`).selectOption(v);
  await page.locator('#pt-begin').click();
  await page.locator('#pt-q').waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.querySelector('#pt-img').naturalWidth > 300);
  assert.deepEqual(problems, []);
  step('saved, closing');
  await app.close();

  // no internet, signed in recently: opens, and the case is still there
  ({ app, problems } = await launch(profile, false));
  page = await windowAt(app, 'nevio://pilot/app/');
  await page.evaluate(() => { location.hash = '#/cases'; });
  await page.locator('#cases-body tr').first().waitFor();
  assert.equal(await page.locator('#cases-body tr').count(), 2);

  step('reopened offline');
  // signing out with no internet: the app closes, and a page says to connect instead of an empty window
  await signOut(app);
  await windowAt(app, 'nevio://pilot/desktop/offline.html');
  await noApp(app);
  await app.close();
});

test('signing out holds: online, after a restart, and offline', { timeout: 60000 }, async () => {
  signedIn = false;
  const profile = newProfile();
  let { app } = await launch(profile);
  const login = await windowAt(app, `http://127.0.0.1:${port}/login`);
  await login.evaluate(url => { location.href = url; }, `http://127.0.0.1:${port}/enter`);
  await windowAt(app, 'nevio://pilot/app/');
  await signOut(app);
  await windowAt(app, `http://127.0.0.1:${port}/login`);
  await noApp(app);
  await app.close();
  ({ app } = await launch(profile)); // the page is still in the gate's cache lifetime
  await windowAt(app, `http://127.0.0.1:${port}/login`);
  await noApp(app);
  await app.close();
  ({ app } = await launch(profile, false));
  await windowAt(app, 'nevio://pilot/desktop/offline.html');
  await noApp(app);
  await app.close();
});

test('someone removed at the gate cannot get back in by going offline', { timeout: 60000 }, async () => {
  signedIn = true;
  const profile = newProfile();
  let { app } = await launch(profile);
  await windowAt(app, 'nevio://pilot/app/');
  await app.close();
  signedIn = false;
  ({ app } = await launch(profile));
  await windowAt(app, `http://127.0.0.1:${port}/login`);
  await app.close();
  ({ app } = await launch(profile, false));
  await windowAt(app, 'nevio://pilot/desktop/offline.html');
  await noApp(app);
  await app.close();
});

test('a Wi-Fi terms page or a sign-in time in the future does not open the app', { timeout: 60000 }, async () => {
  portal = true;
  let { app } = await launch(newProfile());
  await windowAt(app, 'nevio://pilot/desktop/offline.html');
  await noApp(app);
  await app.close();
  portal = false;
  const profile = newProfile();
  fs.writeFileSync(path.join(profile, 'signed-in.json'), '{"at":4102444800000}');
  ({ app } = await launch(profile, false));
  await windowAt(app, 'nevio://pilot/desktop/offline.html');
  await noApp(app);
  await app.close();
});

test('not signed in: the sign-in page first, the app only after it lets you in', { timeout: 60000 }, async () => {
  signedIn = false;
  const { app } = await launch(newProfile());
  const login = await windowAt(app, `http://127.0.0.1:${port}/login`);
  assert.equal(app.windows().some(w => w.url().startsWith('nevio:')), false);
  signedIn = true;
  await login.evaluate(url => { location.href = url; }, `http://127.0.0.1:${port}/app/`);
  const page = await windowAt(app, 'nevio://pilot/app/');
  await page.locator('#v-setup').waitFor({ state: 'visible' });
  await app.close();
});

test('no internet and never signed in: asks to connect, and Try again works', { timeout: 60000 }, async () => {
  const { app } = await launch(newProfile(), false);
  const page = await windowAt(app, 'nevio://pilot/desktop/offline.html');
  assert.equal(await text(page, 'h1'), 'Connect to sign in');
  await page.locator('a.btn').click();
  await windowAt(app, 'nevio://pilot/desktop/offline.html');
  await app.close();
});
