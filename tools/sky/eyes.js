// Makes the pictures and measurements the home page used to work out in every visitor's browser:
//   img/eyes/      the model's maps over the eight samples, drawn by the page's own paintEye()
//   rooms.css      how tall each section is at common widths, so unseen sections can be skipped without the page jumping
// Run after a change to the maps, the samples, or a section's length, then build again:
//   python3 tools/sky/build.py && node tools/sky/eyes.js && python3 tools/sky/build.py
// Needs Playwright with Chromium, and Python with Pillow. Nothing here ships to visitors.
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..'), OUT = path.join(ROOT, 'img', 'eyes');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const IDS = ['5700648', '1464567', '9154271', '6249262', '3099700', '9178598', '8821098', '6991057']; // the hero picker's order
const WIDTHS = [[390, 844], [768, 1024], [1100, 800], [1440, 900], [1920, 1080]];
(async () => {
  const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
  await new Promise(d => srv.listen(0, '127.0.0.1', d));
  const url = `http://127.0.0.1:${srv.address().port}/?intro=off`, b = await chromium.launch(), tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'eyes-'));
  fs.mkdirSync(OUT, { recursive: true });
  const p = await b.newPage(); await p.goto(url);
  const draw = (id, n, mode, src) => p.evaluate(async ([id, n, mode, src]) => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = n; paintEye(im, id, c, mode); return c.toDataURL('image/png').split(',')[1]; }, [id, n, mode, src]);
  const jobs = [];
  for (const id of IDS) for (const n of [96, 240, 300]) jobs.push([`${id}-${n}`, await draw(id, n, 'tint', `img/specimens/ISIC_${id}.webp`)]);
  jobs.push(['5700648-640', await draw('5700648', 640, 'tint', 'img/specimens/ISIC_5700648.webp')], ['case-520', await draw('5700648', 520, 'light', await p.evaluate(() => document.querySelector('#scope img').getAttribute('src')))]);
  for (const [name, png] of jobs) fs.writeFileSync(path.join(tmp, `${name}.png`), Buffer.from(png, 'base64'));
  execFileSync('python3', ['-c', `
import sys, glob, os
from PIL import Image
tmp, out, ids = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
strip = Image.new('RGB', (96 * len(ids), 96))
for i, k in enumerate(ids): strip.paste(Image.open(f'{tmp}/{k}-96.png').convert('RGB'), (96 * i, 0))
strip.save(f'{out}/picks.webp', quality=80, method=6)
for f in glob.glob(tmp + '/*.png'):
    n = os.path.basename(f)[:-4]
    if not n.endswith('-96'): Image.open(f).convert('RGB').save(f'{out}/{n}.webp', quality=90 if n.startswith('case') else 78, method=6)
`, tmp, OUT, IDS.join(',')]);
  fs.rmSync(tmp, { recursive: true });
  // Section heights: everything shown in full, then read.
  const rows = [];
  for (const [w, h] of WIDTHS) {
    const c = await b.newContext({ viewport: { width: w, height: h }, bypassCSP: true }), q = await c.newPage(); await q.goto(url); await q.addStyleTag({ content: 'main > *, .site-foot { content-visibility: visible !important; }' }); await q.waitForTimeout(800);
    rows.push([w, await q.evaluate(() => [...document.querySelectorAll('main > section[class], .site-foot')].filter(s => !s.matches('.hero, .recog')).map(s => [s.classList[0], (c => Math.round(s.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom)))(getComputedStyle(s))]))]); await c.close();
  }
  let css = '/* Made by tools/sky/eyes.js. Sections off screen are neither laid out nor painted; these are their real heights (without padding), held as placeholders. */\n';
  rows.forEach(([w, list], i) => { const body = list.map(([k, px]) => `.${k}{--room:${px}px}`).join(''); css += i ? `@media (min-width: ${Math.round((rows[i - 1][0] + w) / 2)}px) { ${body} }\n` : `${body}\n`; });
  fs.writeFileSync(path.join(__dirname, 'rooms.css'), css);
  console.log(fs.readdirSync(OUT).map(f => `${f} ${Math.round(fs.statSync(path.join(OUT, f)).size / 1024)} KB`).join(', ')); console.log(css);
  await b.close(); srv.close();
})();
