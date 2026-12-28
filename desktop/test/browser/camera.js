// The camera never stays on, and only the latest photo counts.
const L = require('./lib.js');
(async () => {
  const srv = await L.serve(), b = await L.chromium.launch({ args: ['--use-fake-device-for-media-stream=device-count=3', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext({ serviceWorkers: 'block' });
  await ctx.addInitScript(() => { // count live camera tracks, and allow a slow start
    window.__tracks = []; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async c => { if (window.__slow) await new Promise(r => setTimeout(r, window.__slow)); const s = await g(c); window.__tracks.push(...s.getTracks()); return s; };
  });
  const p = await ctx.newPage(); p.on('dialog', d => d.accept()); await L.setup(p, srv.url);
  const live = () => p.evaluate(() => window.__tracks.filter(t => t.readyState === 'live').length);
  await L.go(p, '#/new'); await p.locator('#v-new').waitFor();
  await p.dblclick('#c-scope'); await p.waitForTimeout(1500); L.check('double click: one camera, not two', await live() === 1, await live());
  await p.click('#cam-close'); await p.waitForTimeout(500); L.check('Close turns it off', await live() === 0, await live());
  await p.click('#c-scope'); await p.waitForFunction(() => document.querySelector('#cam-video').videoWidth > 0); await p.focus('#cam-pick');
  for (let i = 0; i < 6; i++) await p.keyboard.press(i % 2 ? 'ArrowUp' : 'ArrowDown'); await p.waitForTimeout(1200);
  L.check('fast switching keeps one camera', await live() === 1, await live()); await p.click('#cam-close'); await p.waitForTimeout(300); L.check('and Close turns it off', await live() === 0, await live());
  await p.evaluate(() => { window.__slow = 900; }); await p.click('#c-scope'); await p.waitForTimeout(100); await p.click('#cam-close'); await p.waitForTimeout(1600); L.check('closed while starting: stays off', await live() === 0, await live());
  await p.click('#c-scope'); await p.waitForTimeout(100); await L.go(p, '#/home'); await p.waitForTimeout(1600); L.check('left while starting: stays off', await live() === 0, await live());
  await L.go(p, '#/scope'); await p.waitForTimeout(100); await p.click('#check-again'); await p.click('#check-again'); await L.go(p, '#/home'); await p.waitForTimeout(2200); L.check('dermatoscope check, left while starting: stays off', await live() === 0, await live());
  await p.evaluate(() => { window.__slow = 0; }); await L.go(p, '#/new'); await p.click('#c-scope'); await p.waitForFunction(() => document.querySelector('#cam-video').videoWidth > 0); await p.waitForTimeout(500);
  await p.evaluate(() => { const t = window.__tracks.find(x => x.readyState === 'live'); t.stop(); t.dispatchEvent(new Event('ended')); }); await p.waitForTimeout(200);
  L.check('unplugged: says so, no capture', /stopped/.test(await p.innerText('#cam-note')) && await p.locator('#cam-shot').isDisabled(), await p.innerText('#cam-note')); await p.click('#cam-close');
  // photos: the last one chosen wins, and Next waits
  await p.evaluate(() => { const c = window.createImageBitmap.bind(window); window.createImageBitmap = async (f, o) => { if (f && f.name && /9154271/.test(f.name)) await new Promise(r => setTimeout(r, 1500)); return c(f, o); }; });
  await p.check('#c-consent'); await p.setInputFiles('#c-file', L.IMG + 'ISIC_9154271.jpg'); await L.next(p); L.check('Next waits for the photo', /Wait for the photo/.test(await p.innerText('#e-1')), await p.innerText('#e-1'));
  await p.setInputFiles('#c-file', L.IMG + 'ISIC_3099700.jpg'); await p.locator('#preview').waitFor(); const src = await p.getAttribute('#c-img', 'src'); await p.waitForTimeout(1900);
  L.check('a slower earlier photo never replaces it', src === await p.getAttribute('#c-img', 'src'));
  await p.setInputFiles('#c-file', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') }); await p.waitForTimeout(300); await L.next(p);
  L.check('a file that fails leaves no old photo behind', await p.locator('#preview').isHidden() && /Add a photo/.test(await p.innerText('#e-1')), await p.innerText('#e-1'));
  // paste straight after ticking consent
  await p.uncheck('#c-consent'); await p.check('#c-consent'); await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 600, 600); const f = new File([await new Promise(r => c.toBlob(r, 'image/png'))], 'p.png', { type: 'image/png' }); const d = new DataTransfer(); d.items.add(f); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
  await p.locator('#preview').waitFor({ timeout: 5000 }).catch(() => {}); L.check('paste works right after consent', await p.locator('#preview').isVisible());
  await p.check('#q-override'); await p.check('input[name="scope"][value="dermatoscope"]'); await L.toResult(p); L.check('failed photo check repeated beside the result', /failed a check/.test(await p.innerText('#r-quality')), await p.innerText('#r-quality'));
  // going by its name: a dermatoscope answers the question; a camera that could be the laptop's own is asked about
  await ctx.addInitScript(() => { const list = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices); navigator.mediaDevices.enumerateDevices = async () => (await list()).map(d => (d.kind === 'videoinput' ? { deviceId: d.deviceId, groupId: d.groupId, kind: d.kind, label: localStorage.getItem('test-name') || d.label } : d)); });
  for (const [name, want] of [['DermLite Webcam', 'dermatoscope'], ['USB2.0 HD UVC WebCam (13d3:5a01)', ''], ['Integrated Camera', '']]) {
    // a fresh page each time: reloading over an open case asks "Leave this case?" mid-reload
    await p.evaluate(n => localStorage.setItem('test-name', n), name); const q = await ctx.newPage(); q.on('dialog', d => d.accept().catch(() => {})); await q.goto(srv.url + '#/home'); await q.locator('#v-home').waitFor(); await L.go(q, '#/new'); await q.click('#c-scope'); await q.waitForFunction(() => document.querySelector('#cam-video').videoWidth > 0); await q.locator('#cam-shot:enabled').click(); await q.locator('#preview').waitFor();
    const got = await q.evaluate(() => (document.querySelector('input[name="scope"]:checked') || {}).value || ''); await q.close(); L.check(`"${name}": ${want ? 'taken as a dermatoscope' : 'asked about'}`, got === want, got);
  }
  await b.close(); srv.close(); L.done();
})().catch(e => { console.log('FAIL script:', e.message.split('\n')[0]); process.exit(1); });
