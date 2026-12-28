// Helpers for driving the pilot app in a real browser, and a local server for it that can fail or change
// single files. Nothing here reaches the internet.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium: browser } = require('playwright-core');
// CHROMIUM points at a browser already on this machine; otherwise the one Playwright installed is used.
const chromium = { launch: (o = {}) => browser.launch({ ...o, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) }) };
const ROOT = path.join(__dirname, '..', '..', '..'), IMG = path.join(ROOT, 'img', 'demo') + path.sep;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
async function serve() {
  const rules = { fail: new Set(), status: {}, edit: {} };
  const s = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    if (rules.fail.has(p)) return q.socket.destroy();
    if (rules.status[p]) { r.writeHead(rules.status[p]); return r.end('x'); }
    const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    let b = fs.readFileSync(f); if (rules.edit[p]) b = Buffer.from(rules.edit[p](b.toString()));
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': 'no-store' }); r.end(b);
  });
  await new Promise(d => s.listen(0, '127.0.0.1', d));
  return { url: `http://127.0.0.1:${s.address().port}/app/`, rules, close: () => { s.closeAllConnections(); s.close(); } };
}
const results = [];
const check = (name, ok, got) => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${JSON.stringify(got)}`}`); };
const setup = async (p, url) => { await p.goto(url); await p.fill('#s-site', 'S01'); await p.check('#s-understand'); await p.click('#setup-form button[type="submit"]'); await p.locator('#v-home').waitFor(); };
const go = (p, hash) => p.evaluate(h => { location.hash = h; }, hash);
const photo = async (p, id = '5700648') => { await p.check('#c-consent'); await p.setInputFiles('#c-file', `${IMG}ISIC_${id}.jpg`); await p.locator('#preview').waitFor(); if (await p.locator('#scope-q').isVisible()) await p.check('input[name="scope"][value="dermatoscope"]'); };
const choose = (p, name, v) => p.click(`label.choice:has(input[name="${name}"][value="${v}"])`);
// The app ignores a second press within 400 ms of a step opening, so a double tap can't skip one.
const next = async p => { await p.waitForTimeout(420); await p.click('#next'); };
const toResult = async (p, first = 'review') => { await next(p); await next(p); await choose(p, 'first', first); await next(p); await p.locator('#result').waitFor({ timeout: 60000 }); };
const record = async p => { await go(p, '#/home'); await p.locator('#v-home').waitFor(); await go(p, '#/new'); await p.locator('#v-new').waitFor(); await photo(p); await toResult(p); await next(p); await choose(p, 'final', 'urgent'); await next(p); await p.locator('#saved').waitFor(); return p.innerText('#saved-id'); };
const count = p => p.evaluate(() => new Promise(d => { const r = indexedDB.open('nevio-pilot'); r.onsuccess = () => { const c = r.result.transaction('cases').objectStore('cases').getAllKeys(); c.onsuccess = () => { r.result.close(); d(c.result); }; }; }));
const done = () => { console.log(`${results.filter(Boolean).length} of ${results.length} ok`); process.exit(results.every(Boolean) ? 0 : 1); };
module.exports = { ROOT, chromium, serve, check, setup, go, photo, choose, next, toResult, record, count, done, IMG };
