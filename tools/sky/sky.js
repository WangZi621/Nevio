// The page's moving parts. Anything that moves with the scroll goes through follow() (in classic.html), so the browser moves
// finished layers by itself; anything that runs once is started by an observer. No effect measures the page while it scrolls.
const hero = $('.hero');
// Entrances: whatever is above the screen counts as seen, and is finished there and then, so nothing replays on the way up.
const seenOnce = (els, run, below = '-3%') => {
  if (!('IntersectionObserver' in window)) return els.forEach(e => run(e, true));
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); run(e.target, e.boundingClientRect.top < 0); } }), { rootMargin: `100000px 0px ${below} 0px` });
  els.forEach(e => io.observe(e));
};
setTimeout(() => { // once the rest of the page script has run
  // Paintings drift a little slower than the page
  if (!isLite()) $$('.band-art').forEach(b => whenNear(b, () => follow(b, b.querySelector('img'), [{ transform: 'translateY(-7%)' }, { transform: 'translateY(7%)' }], 'cover 0%', 'cover 100%', (top, h, vh) => (vh - top) / (vh + h))));
  // The privacy statement's words come into focus as it scrolls up
  words.forEach((w, i) => { const n = words.length, a = 10 + (i / n) * 55, z = 10 + ((i + 1) / n) * 55;
    follow(statement, w, [{ opacity: 0.16, filter: isLite() ? 'none' : 'blur(8px)' }, { opacity: 1, filter: isLite() ? 'none' : 'blur(0px)' }], `cover ${a}vh`, `cover ${z}vh`, (top, h, vh) => (vh - top - vh * a / 100) / (vh * (z - a) / 100)); });
  // The line through a pilot's steps fills, and the case photo comes closer, with the scroll
  follow(runSteps, runSteps, [{ transform: innerWidth > 900 ? 'scaleX(0)' : 'scaleY(0)' }, { transform: 'none' }], 'cover 15vh', 'cover 75vh', (top, h, vh) => (vh * 0.85 - top) / (vh * 0.6), '::after');
  if (pinned.matches && !isLite()) $$('.scope-clip img, .scope-clip canvas').forEach(el => follow(caseTrack, el, [{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }], ...PINNED));
}, 0);

// ---- focus lines. They are drawn once, dealt into a few sheets, and a burst moves the sheets: moving every line by itself
// made the browser lay out 160 of them again on every frame. ----
function sheets(svg, many, count, line) {
  const seed = many * 1.37, rnd = (i, k) => { const x = Math.sin(i * seed + k * 271.3) * 43758.5453; return x - Math.floor(x); };
  const piles = Array.from({ length: count }, () => []);
  for (let i = 0; i < many; i++) piles[i * 7 % count].push(line((i / many) * Math.PI * 2 + (rnd(i, 1) - 0.5) * 0.06, k => rnd(i, k)));
  return piles.map((lines, i) => { const sheet = i ? svg.cloneNode(false) : svg; if (i) { sheet.removeAttribute('id'); svg.after(sheet); } sheet.innerHTML = lines.join(''); return sheet; });
}
const ray = (a, r1, r2, o, sx = 1, sy = 1) => `<line x1="${(Math.cos(a) * r2 * sx).toFixed(1)}" y1="${(Math.sin(a) * r2 * sy).toFixed(1)}" x2="${(Math.cos(a) * r1 * sx).toFixed(1)}" y2="${(Math.sin(a) * r1 * sy).toFixed(1)}" style="opacity:${o.toFixed(2)}"/>`;
const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
// The front page's lines shoot in toward the lens once, as the page opens
(() => {
  const svg = $('#speed'); if (!svg) return;
  const all = sheets(svg, 150, 4, (a, r) => ray(a, 113 + r(2) * 14, 158 + r(3) ** 0.7 * 92, 0.18 + r(4) * 0.62));
  if (reduce.matches || !svg.animate) return;
  all.forEach(x => { x.style.opacity = 0; });
  window.addEventListener('nevio-entered', () => all.forEach((x, i) => { x.style.opacity = ''; x.animate([{ opacity: 0, scale: 1.7 }, { opacity: 1, scale: 1 }], { duration: 800, delay: 60 + i * 130, easing: OUT, fill: 'backwards' }); }), { once: true });
})();
// The case and the comparison: whenever a detail or a rival changes the figures, lines burst in and fade
[['#burst', 'nevio-rescore', 90, (a, r) => ray(a, 48 + r(2) * 4, 60 + r(3) ** 0.8 * 26, 0.3 + r(4) * 0.6)],
 ['#vs-lines', 'nevio-vs', 70, (a, r) => ray(a, 1 + r(2) * 0.12, 1.35 + r(3) ** 0.8 * 0.75, 0.35 + r(4) * 0.55, 44, 28)]].forEach(([id, event, many, line]) => {
  const svg = $(id); if (!svg) return; const all = sheets(svg, many, 3, line);
  window.addEventListener(event, () => {
    if (reduce.matches || !svg.animate) return;
    all.forEach((x, i) => x.animate([{ opacity: 0, scale: 1.14 }, { opacity: 1, scale: 1, offset: 0.3 }, { opacity: 0, scale: 0.98 }], { duration: 900, delay: i * 65, easing: OUT }));
  });
});

// ---- the room sign: the page is a museum of blue, one tradition per room; the sign names the room in view ----
(() => {
  const sign = $('#room-sign'); if (!sign || !('IntersectionObserver' in window)) return;
  const rooms = $$('[data-room]'), b = sign.querySelector('b'), span = sign.querySelector('span');
  let current = '';
  const show = el => {
    const r = el.dataset.room; if (r === current) return; current = r;
    b.textContent = r; span.textContent = el.dataset.medium;
    sign.classList.remove('swap'); void sign.offsetWidth; sign.classList.add('swap');
  };
  // The room whose span crosses the middle of the screen is the one you are in.
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) show(e.target); }, { rootMargin: '-50% 0px -50% 0px' });
  rooms.forEach(r => io.observe(r));
  // The sign appears once the visitor has left the first room's doorway, and stays off over the footer.
  const foot = $('.t-foot'), first = $('.hero'), seen = new Map();
  const edge = new IntersectionObserver(es => { for (const e of es) seen.set(e.target, e.isIntersecting); sign.classList.toggle('on', !seen.get(first) && !seen.get(foot)); }, { rootMargin: '-40% 0px -15% 0px' });
  edge.observe(first); if (foot) edge.observe(foot);
})();

// ---- the engravings far down the page load only when they come near (their masks are most of the weight) ----
(() => {
  const art = $$('.plate-head > i, .fw-mask'); if (!art.length) return;
  if (!('IntersectionObserver' in window)) { art.forEach(a => a.classList.add('art-in')); return; }
  const near = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('art-in'); near.unobserve(e.target); } }), { rootMargin: '2600px 0px' });
  art.forEach(a => near.observe(a));
})();

// ---- art unrolls into view, headings rise word by word: each once, the first time it is seen ----
(() => {
  if (reduce.matches || !('IntersectionObserver' in window)) return;
  const art = $$('.band-art, .plate-art, .plate-head, .plaque, .room, .medallion');
  art.forEach(el => el.classList.add('unroll'));
  // Split headings into words, only where a heading is plain text, so nothing inside it is lost.
  const heads = $$('main h2').filter(h => [...h.childNodes].every(n => n.nodeType === 3));
  heads.forEach(h => {
    const words = h.textContent.trim().split(/\s+/); h.setAttribute('aria-label', h.textContent.trim()); h.textContent = '';
    words.forEach((w, i) => {
      const o = document.createElement('span'), inner = document.createElement('span');
      o.className = 'w'; o.setAttribute('aria-hidden', 'true'); inner.textContent = w; inner.style.setProperty('--i', i);
      o.appendChild(inner); h.appendChild(o); if (i < words.length - 1) h.appendChild(document.createTextNode(' '));
    });
    h.classList.add('words');
  });
  seenOnce([...art, ...heads], (el, above) => { if (above) el.classList.add('now'); el.classList.add('seen'); });
})();

// ---- the hero window: the patient network demo, small. Eight samples, photo only or with the patient's details,
// the research model's real layer outputs sweeping through layer by layer, then the scores and the suggestion. ----
// (Runs after the rest of the page script, which defines SPECIMENS, MAP_KEY, ramp and paintEye.)
setTimeout(() => {
  const card = $('#hero-card'); if (!card) return;
  const ORDER = ['5700648', '1464567', '9154271', '6249262', '3099700', '9178598', '8821098', '6991057'];
  const NAMES = { 5700648: ['Melanoma in situ', 'melanoma'], 1464567: ['Basal cell carcinoma', 'other skin cancer'], 9154271: ['Basal cell carcinoma', 'other skin cancer'], 6249262: ['Basal cell carcinoma', 'other skin cancer'],
                  3099700: ['Seborrheic keratosis', 'benign'], 9178598: ['Seborrheic keratosis', 'benign'], 8821098: ['Seborrheic keratosis', 'benign'], 6991057: ['Seborrheic keratosis', 'benign'] };
  const L = ['img', 'm1', 'm2', 'm3', 'h1', 'h2', 'h3'];
  const cv = {}; L.forEach(k => { cv[k] = { el: card.querySelector(`canvas[data-l="${k}"]`) }; });
  const rows = [...card.querySelectorAll('.hc-scores li')], word = $('#hp-word'), verdict = card.querySelector('.hc-verdict'), count = $('#hp-count');
  const modeBtns = [...card.querySelectorAll('.hc-seg button')], pick = $('#hp-pick'), map = $('#hp-map');
  const given = id => {
    const pt = SPECIMENS[id].patient, bits = [pt.age, pt.sex, ((typeof SITE_WORDS !== 'undefined' && SITE_WORDS[pt.site]) || 'site not given').toLowerCase()];
    if (pt.diameterMm) bits.push(pt.diameterMm + ' mm');
    if (pt.melanocytic === 'yes') bits.push('looks like a mole'); else if (pt.melanocytic === 'no') bits.push('doesn\u2019t look like a mole');
    return bits.join(', ');
  };
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  const paint = s => paintStrip(s.el, s, dpr(), '#1E3E8E');
  const size = () => L.forEach(k => { const s = cv[k], w = s.el.clientWidth, h = s.el.clientHeight; s.el.width = Math.max(1, Math.round(w * dpr())); s.el.height = Math.max(1, Math.round(h * dpr())); paint(s); });
  const sweep = (k, to, dur, delay) => new Promise(res => {
    const s = cv[k]; s.a = s.b || to; s.b = to; s.p = 0;
    if (!dur || reduce.matches) { s.p = 1; paint(s); return res(); }
    setTimeout(() => { const t0 = performance.now(); const f = t => { s.p = Math.min(1, (t - t0) / dur); paint(s); if (s.p < 1) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }, delay || 0);
  });
  let shown = [0.82, 0.17, 0.02], anim = 0, finish = 0;
  let srT = 0;
  const scores = (p, w, motion) => {
    const tone = TONE[w] || 'review', from = shown.slice(); shown = p.slice();
    card.dataset.tone = tone; verdict.dataset.tone = tone;
    const changed = word.textContent !== w; word.textContent = w;
    // Screen readers hear the settled result once, not the numbers counting.
    clearTimeout(srT); srT = setTimeout(() => { const sr = $('#hp-sr'); if (sr) sr.textContent = `Melanoma ${Math.round(p[0] * 100)}%, benign ${Math.round(p[1] * 100)}%, other skin cancer ${Math.round(p[2] * 100)}%: ${w}.`; }, 1000);
    rows.forEach((li, i) => li.querySelector('.fill').style.setProperty('--v', p[i].toFixed(3)));
    cancelAnimationFrame(anim); clearTimeout(finish);
    if (!motion) { rows.forEach((li, i) => { li.querySelector('.hc-n').textContent = Math.round(p[i] * 100); }); return; }
    if (changed) { verdict.classList.remove('stamp'); void verdict.offsetWidth; verdict.classList.add('stamp'); }
    const cells = rows.map(li => li.querySelector('.hc-n')), end = () => cells.forEach((el, i) => { setText(el, Math.round(p[i] * 100)); });
    const t0 = performance.now();
    const f = t => { const k = clamp((t - t0) / 800, 0, 1), e = 1 - Math.pow(1 - k, 3); if (k >= 1) return end(); cells.forEach((el, i) => { setText(el, Math.round((from[i] + (p[i] - from[i]) * e) * 100)); }); anim = requestAnimationFrame(f); };
    anim = requestAnimationFrame(f); clearTimeout(finish); finish = setTimeout(() => { cancelAnimationFrame(anim); end(); }, 920);
  };
  let D = null, cur = '5700648', mode = 'details', run = 0, played = false;
  // Live: the real model, loaded once and run here. LIVE holds each sample's live outputs once computed.
  const LIVE = {}; let live = null, liveState = 'idle';
  const body = card.querySelector('.app-body'), load = $('#hp-load'), loadT = $('#hp-load-t'), loadS = $('#hp-load-s'), bar = $('#hp-bar'), loadN = $('#hp-load-n'), cap = $('#hp-cap'), runBtn = $('#hp-run');
  const mb = n => (n / 1048576).toFixed(1);
  const captionLive = r => { cap.firstChild.textContent = `Computed on this device just now: ${r.runs} runs of the research model in ${(r.ms / 1000).toFixed(1)} s, and nothing was uploaded. The same model as our live demo, on biopsy-confirmed sample photos from the ISIC Archive. Pick a sample, then switch. `; };
  const compute = async id => { if (!LIVE[id]) { count.textContent = 'running here'; LIVE[id] = await live.run(id); count.textContent = ''; } captionLive(LIVE[id]); return LIVE[id]; };
  const beginLive = async () => {
    if (liveState !== 'idle') return; liveState = 'loading'; runBtn.hidden = true;
    load.hidden = false; card.classList.add('loading'); body.inert = true;
    loadT.textContent = 'Loading the research model'; loadS.textContent = 'Downloading it once (about 21 MB). It runs here, on this device, and nothing is uploaded.';
    try {
      live = await import('/assets/hero-live.js?v=20261222');
      await live.prepare({
        onProgress: (got, total) => { const f = Math.min(1, got / total); bar.style.transform = `scaleX(${f.toFixed(3)})`; loadN.textContent = `${mb(got)} of ${mb(total)} MB`; },
        onPreparing: () => { bar.style.transform = 'scaleX(1)'; loadT.textContent = 'Preparing it on this device'; loadS.textContent = `Starting the runtime (about ${live.RUNTIME_MB} MB, also once).`; loadN.textContent = ''; },
      });
      loadT.textContent = 'Running on this device'; loadS.textContent = 'Scoring the sample photo alone, then with the patient\u2019s details.'; loadN.textContent = '';
      await compute(cur);
      liveState = 'ready'; load.hidden = true; card.classList.remove('loading'); body.inert = false;
      played = true; show(cur, 'photo', 'instant'); setTimeout(() => { if (mode === 'photo') show(cur, 'details', 'add'); }, 900);
    } catch (e) {
      liveState = 'failed'; loadT.textContent = 'The model could not load here'; loadS.textContent = `${e && e.message ? e.message + ' ' : ''}Showing the outputs recorded from the same model instead.`; loadN.textContent = '';
      setTimeout(() => { load.hidden = true; card.classList.remove('loading'); body.inert = false; show(cur, 'photo', 'instant'); setTimeout(() => show(cur, 'details', 'add'), 900); }, 2600);
    }
  };
  runBtn.addEventListener('click', () => beginLive());
  const sample = id => { const im = new Image(); im.src = `img/specimens/ISIC_${id}.webp`; return im; };
  const setHead = id => {
    $('#hp-name').textContent = NAMES[id][0]; $('#hp-bx').textContent = `Biopsy-confirmed ${NAMES[id][1]}, ISIC Archive`; $('#hp-case').textContent = `Sample ISIC_${id}`;
    showEye(() => sample(id), id, map, 'tint');
    [...pick.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  };
  const show = async (id, next, how) => {
    if (!D) return; const my = ++run;
    if (liveState === 'ready' && !LIVE[id]) { try { await compute(id); } catch (e) {} if (my !== run) return; }
    card.classList.toggle('snap', how === 'instant');
    const src = LIVE[id], r = src ? { img: src.img } : D[id], st = src ? src[next] : r[next], motion = how !== 'instant' && !reduce.matches;
    if (src) captionLive(src);
    if (id !== cur || how === 'instant') { setHead(id); }
    cur = id; mode = next; card.dataset.mode = next;
    modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === next)));
    $('#hp-given').textContent = next === 'photo' ? 'Left blank' : given(id);
    const w = src ? src[next].w : SPECIMENS[id][next === 'photo' ? 'pt' : 'dt'], p = src ? src[next].p : SPECIMENS[id][next === 'photo' ? 'photo' : 'details'];
    if (!motion) { L.forEach(k => sweep(k, k === 'img' ? r.img : st[k], 0)); scores(p, w, false); count.textContent = ''; return; }
    if (how === 'add') {
      await sweep('img', r.img, cv.img.b ? 0 : 300);
      const seq = ['m1', 'm2', 'm3', 'h1', 'h2', 'h3'];
      for (let i = 0; i < seq.length; i++) {
        if (my !== run) return;
        count.textContent = `layer ${i + 2} of 7`;
        await sweep(seq[i], st[seq[i]], 340, i === 3 ? 160 : 40);
      }
      if (my !== run) return;
      count.textContent = ''; scores(p, w, true); return;
    }
    count.textContent = '';
    await Promise.all(L.map(k => sweep(k, k === 'img' ? r.img : st[k], 420)));
    if (my === run) scores(p, w, true);
  };
  modeBtns.forEach(b => b.addEventListener('click', () => { played = true; if (b.dataset.mode !== mode) show(cur, b.dataset.mode, b.dataset.mode === 'details' ? 'add' : 'quick'); }));
  // The sample picker: each sample shown as the model's map, never the photo.
  pick.innerHTML = ORDER.map(id => `<button type="button" data-id="${id}" aria-pressed="${id === cur}" aria-label="${NAMES[id][0]}"><canvas width="96" height="96"></canvas></button>`).join('');
  // All eight thumbnails come in one small picture.
  const sheet = new Image();
  sheet.onload = () => [...pick.children].forEach((b, i) => b.querySelector('canvas').getContext('2d').drawImage(sheet, i * 96, 0, 96, 96, 0, 0, 96, 96));
  sheet.onerror = () => [...pick.children].forEach(b => { const im = sample(b.dataset.id); im.onload = () => { try { paintEye(im, b.dataset.id, b.querySelector('canvas'), 'tint'); } catch (e) { /* no map */ } }; });
  sheet.src = 'img/eyes/picks.webp';
  [...pick.children].forEach(b => {
    b.addEventListener('click', () => { played = true; show(b.dataset.id, 'photo', 'quick').then(() => setTimeout(() => { if (cur === b.dataset.id && mode === 'photo') show(cur, 'details', 'add'); }, 700)); });
  });
  setHead(cur);
  layerRuns().then(runs => {
    D = runs;
    size(); if (window.ResizeObserver) new ResizeObserver(size).observe($('#hp-layers'));
    const lensed = () => hero.classList.contains('hz-on');
    const start = () => {
      card.classList.add('up');
      // The real outputs, recorded from the same model, play at once for everyone. Running the model here takes a
      // download of about 35 MB and some seconds of work, so it waits to be asked (the button under the window).
      runBtn.hidden = false;
      if (reduce.matches || played) { show(cur, 'details', 'instant'); return; }
      whenNear(card, () => setTimeout(() => { if (!played) show(cur, 'details', 'add'); }, lensed() ? 350 : 900), '-25% 0px -25% 0px');
    };
    const go = () => {
      if (!reduce.matches && !played) show(cur, 'photo', 'instant'); // photo only first, set before anyone sees it
      if (lensed()) { card.classList.add('up'); if (window.__hzOpen) start(); else window.addEventListener('nevio-portal', start, { once: true }); } else start();
    };
    if (document.documentElement.classList.contains('entered')) go(); else window.addEventListener('nevio-entered', go, { once: true });
  }).catch(() => card.classList.add('up'));
}, 0);

// ---- the painting under the pointer: its own ink shows through the cobalt print, and loose ink swarms around the pointer ----
setTimeout(() => {
  const heroEl = $('.hz-stage') || $('.hero'), color = $('.sky-color'), cvs = $('#swarm'); if (!heroEl || !cvs) return;
  if (!fine.matches || isLite()) return;
  // Where the pointer rests, the print develops into the painting itself: a soft round window slides over it (moved, never redrawn).
  let px = 0, py = 0, pend = 0, box = null; const under = color && color.firstElementChild;
  const put = () => { pend = 0; if (!under) return; color.style.transform = `translate3d(${px - 230}px, ${py - 230}px, 0)`; under.style.transform = `translate3d(${230 - px}px, ${230 - py}px, 0)`; };
  const aim = e => { px = e.clientX - box.left; py = e.clientY - box.top; if (!pend) pend = requestAnimationFrame(put); };
  heroEl.addEventListener('pointerenter', e => { box = heroEl.getBoundingClientRect(); if (under) { under.style.width = box.width + 'px'; under.style.height = box.height + 'px'; } aim(e); heroEl.classList.add('lit'); });
  heroEl.addEventListener('pointermove', e => { if (!box || isLite()) return; aim(e); }, { passive: true });
  window.addEventListener('scroll', () => { if (heroEl.classList.contains('lit')) box = heroEl.getBoundingClientRect(); }, { passive: true });
  heroEl.addEventListener('pointerleave', () => heroEl.classList.remove('lit'));
  if (reduce.matches) return;
  // Ink swarm: particles sit on the painting's own ink; the pointer lifts them into a swirl, and they settle back when it stops.
  const art = $('.hero .sky img'), g = cvs.getContext('2d');
  let P = [], W = 0, H = 0, mx = -9999, my = -9999, lastMove = 0, raf = 0;
  const build = () => {
    const r = heroEl.getBoundingClientRect(), d = Math.min(1.5, devicePixelRatio || 1); W = r.width; H = r.height;
    cvs.width = Math.round(W * d); cvs.height = Math.round(H * d); g.setTransform(d, 0, 0, d, 0, 0);
    if (!art.naturalWidth) return;
    const sw = 320, sh = Math.round(sw * art.naturalHeight / art.naturalWidth), off = document.createElement('canvas'); off.width = sw; off.height = sh;
    const o = off.getContext('2d', { willReadFrequently: true }); o.drawImage(art, 0, 0, sw, sh);
    let px; try { px = o.getImageData(0, 0, sw, sh).data; } catch (e) { return; }
    const s = Math.max(W / sw, H / sh), ox = (W - sw * s) * 0.5, oy = (H - sh * s) * 0.45, pts = [];
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const k = (y * sw + x) * 4, l = (px[k] + px[k + 1] + px[k + 2]) / 765; if (l < 0.58) pts.push([ox + x * s, oy + y * s]); }
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    P = []; const N = Math.min(1800, pts.length);
    for (let i = 0; i < N; i++) { const q = pts[Math.floor(rnd() * pts.length)], hx = q[0] + (rnd() - 0.5) * s, hy = q[1] + (rnd() - 0.5) * s; P.push({ hx, hy, x: hx, y: hy, vx: 0, vy: 0, k: 0.7 + rnd() * 0.6, sz: 0.8 + rnd() * 1.6 }); }
  };
  let wipe = null;
  const step = t => {
    raf = 0; if (wipe) g.clearRect(wipe[0] - 4, wipe[1] - 4, wipe[2] - wipe[0] + 8, wipe[3] - wipe[1] + 8); wipe = null;
    const active = t - lastMove < 1400, R = 170; let moving = false;
    g.fillStyle = '#1E3E8E';
    for (const p of P) {
      if (p.still && (!active || Math.abs(p.hx - mx) > R || Math.abs(p.hy - my) > R)) continue;
      if (active) {
        const dx = p.x - mx, dy = p.y - my, d = Math.hypot(dx, dy) || 1;
        if (d < R) { const f = (1 - d / R) * 1.4 * p.k; p.vx += (dx / d) * f * 0.6 + (-dy / d) * f * 1.6; p.vy += (dy / d) * f * 0.6 + (dx / d) * f * 1.6; }
      }
      p.vx += (p.hx - p.x) * 0.018; p.vy += (p.hy - p.y) * 0.018; p.vx *= 0.9; p.vy *= 0.9; p.x += p.vx; p.y += p.vy;
      const disp = Math.hypot(p.x - p.hx, p.y - p.hy);
      p.still = !(disp > 0.4 || Math.abs(p.vx) + Math.abs(p.vy) > 0.05); if (!p.still) moving = true;
      if (disp > 1.2) { g.globalAlpha = Math.min(0.9, disp / 26); g.fillRect(p.x, p.y, p.sz, p.sz); wipe = wipe ? [Math.min(wipe[0], p.x), Math.min(wipe[1], p.y), Math.max(wipe[2], p.x + p.sz), Math.max(wipe[3], p.y + p.sz)] : [p.x, p.y, p.x + p.sz, p.y + p.sz]; }
    }
    g.globalAlpha = 1;
    if (active || moving) raf = requestAnimationFrame(step); else cvs.style.visibility = 'hidden';
  };
  heroEl.addEventListener('pointermove', e => { if (isLite()) return; if (!box) return; mx = e.clientX - box.left; my = e.clientY - box.top; lastMove = performance.now(); if (!raf) { cvs.style.visibility = 'visible'; raf = requestAnimationFrame(step); } }, { passive: true });
  window.addEventListener('nevio-lite', () => { cancelAnimationFrame(raf); raf = 0; g.clearRect(0, 0, W, H); });
  const go = () => build(); if (art.complete && art.naturalWidth) go(); else art.addEventListener('load', go, { once: true });
  let rt = 0; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 200); });
}, 0);

// ---- anything that rises in shows at once when it takes keyboard focus ----
document.addEventListener('focusin', e => { const rv = e.target.closest && e.target.closest('.rv'); if (rv) rv.classList.add('in'); });

// ---- numbers count up the first time they are seen ----
(() => {
  if (reduce.matches || !('IntersectionObserver' in window)) return;
  const els = $$('.pn-gain b, .facts dt').filter(el => /\d/.test(el.textContent));
  const run = el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let node, target = null;
    while ((node = walker.nextNode())) if (/\d/.test(node.nodeValue)) { target = node; break; }
    if (!target) return;
    const final = target.nodeValue, m = final.match(/(\d[\d,]*\.?\d*)/); if (!m) return;
    const num = parseFloat(m[1].replace(/,/g, '')), dec = (m[1].split('.')[1] || '').length, t0 = performance.now(), D = 1200;
    const tick = t => {
      if (target.nodeValue !== last) return; // something else changed it; leave it
      const f = clamp((t - t0) / D, 0, 1), e = 1 - Math.pow(1 - f, 3);
      last = target.nodeValue = final.replace(m[1], (num * e).toFixed(dec));
      if (f < 1) requestAnimationFrame(tick); else { target.nodeValue = final; if (region) region.removeAttribute('aria-busy'); }
    };
    const region = el.closest('[aria-live]'); if (region) region.setAttribute('aria-busy', 'true');
    let last = target.nodeValue = final.replace(m[1], (0).toFixed(dec));
    requestAnimationFrame(tick);
  };
  seenOnce(els, (el, above) => { if (!above) run(el); }, '-6%');
})();

// ---- prints and objects tilt a little toward the pointer ----
(() => {
  if (reduce.matches || !fine.matches) return;
  $$('.plate-art img, .plaque img, .medallion, .people .face').forEach(el => {
    el.classList.add('tilt');
    el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(); el.style.setProperty('--tx', (((e.clientX - r.left) / r.width - 0.5) * 10).toFixed(2) + 'deg'); el.style.setProperty('--ty', (((e.clientY - r.top) / r.height - 0.5) * -10).toFixed(2) + 'deg'); });
    el.addEventListener('pointerleave', () => { el.style.setProperty('--tx', '0deg'); el.style.setProperty('--ty', '0deg'); });
  });
})();

// ---- the collection: the works are hung once when the wall comes into view, then drift at their own pace as you scroll ----
(() => {
  const wall = $('.salon-wall'); if (!wall) return;
  if (reduce.matches || !('IntersectionObserver' in window)) { wall.classList.add('hung'); return; }
  seenOnce([wall], (el, above) => { if (above) el.classList.add('now'); el.classList.add('hung'); }, '-8%');
  if (isLite() || innerWidth <= 1000) return;
  const drift = [-0.07, 0.05, -0.03, 0.08, -0.05, 0.03];
  whenNear(wall, () => $$('.fw').forEach((f, i) => { const d = drift[i % 6] * 700; follow(wall, f, [{ transform: `translateY(${d}px)` }, { transform: `translateY(${-d}px)` }], 'cover 0%', 'cover 100%', (top, h, vh) => (vh - top) / (vh + h)); }));
})();


// ---- the portal: scrolling the first screen goes through the lens. The headline parts, the opening grows until night fills
// the screen, and the picture in the lens flies into its place in the demo window. Wide screens only. ----
// Made to feel even: the opening grows by the same share for every turn of the wheel (about 27%, where it used to jump from 5%
// to 79%), one picture stays whole from the first screen to the window instead of two half-transparent ones crossing, and the
// window already shows the first result before it can be seen. Every part is a finished layer the browser moves by itself.
(() => {
  const stage = $('.hz-stage'), lens = $('#hz-lens'); if (!hero || !stage || !lens) return;
  const L = $('.hz-l'), Rr = $('.hz-r'), win = $('#hero-card'), world = $('.hz-world'), disc = $('.hz-disc'), pic = $('.hz-disc img'), slot = $('#hp-map');
  const box = $('.hz-inside .hero-stage'), ring = $('.hz-ring'), hint = $('.hz-hint'), foot = $('.hero-foot');
  const soft = [$('.hero-head .hero-sub'), $('.hero-head .actions'), $('.hz-wash')];
  // Decided once, at load, and never taken away while someone scrolls: removing it made the page jump.
  const lightAtLoad = isLite() && document.documentElement.dataset.lite !== 'size';
  const wideEnough = () => innerWidth >= 900 && innerHeight >= 620 && !reduce.matches && !lightAtLoad;
  const soften = t => t * t * (3 - 2 * t), glide = t => t * t * t * (t * (6 * t - 15) + 10), mix = (a, b, t) => a + (b - a) * t, grow = (a, b, t) => a * (b / a) ** t;
  const GROWN = 0.5, WINDOW = [0.5, 0.57], FLY = [0.5, 0.72], LANDED = 0.73; // shares of the scroll
  let on = false, stops = [], key = '';
  const setup = () => {
    const want = wideEnough();
    if (want !== on) { on = want; key = ''; hero.classList.toggle('hz-on', on); if (!on) hero.classList.remove('hz-open', 'hz-shut'); }
    if (!on) { stops.forEach(x => x()); stops = []; return; }
    const W = document.documentElement.clientWidth, H = innerHeight, tall = box.offsetHeight, hb = $('.hz-on .hero-head').offsetTop + $('.hz-on .hero-head').offsetHeight, was = [W, H, tall, hb].join(); if (was === key) return; key = was;
    stops.forEach(x => x()); stops = [];
    const HH = $('.t-head').offsetHeight, fit = Math.min(1, (H - HH - 40) / Math.max(1, tall));
    // The lens sits under the headline and its buttons, never over them; on short windows it shrinks to the room left.
    const r0 = Math.max(48, Math.min(W * 0.09, 132, (H - hb - 64) / 2)), lo = hb + r0 + 28;
    const cy = Math.round(Math.max(lo, Math.min(H - r0 - 64, Math.max(H * 0.6, lo)))), R = Math.ceil(Math.hypot(W / 2, Math.max(cy, H - cy)) * 1.03);
    hero.style.setProperty('--cy', cy + 'px'); hero.style.setProperty('--r0', r0 + 'px'); hero.style.setProperty('--hh', HH + 'px');
    ring.style.width = r0 * 2 + 'px';
    Object.assign(lens.style, { width: R * 2 + 'px', height: R * 2 + 'px', left: W / 2 - R + 'px', top: cy - R + 'px' });
    Object.assign(world.style, { width: W + 'px', height: H + 'px', left: R - W / 2 + 'px', top: R - cy + 'px', transformOrigin: `${W / 2}px ${cy}px` });
    // Where the picture lands: its own place in the window, as the window will stand (scaled to fit about its top centre).
    let ox = 0, oy = 0; for (let e = slot; e && e !== box; e = e.offsetParent) { ox += e.offsetLeft; oy += e.offsetTop; }
    let bx = 0, by = 0; for (let e = box; e && e !== stage; e = e.offsetParent) { bx += e.offsetLeft; by += e.offsetTop; }
    const half = slot.offsetWidth / 2, sr = half * fit, sx = bx + box.offsetWidth / 2 + (ox + half - box.offsetWidth / 2) * fit, sy = by + (oy + half) * fit;
    const big = Math.max(r0 * 1.6, Math.min(400, (H - HH) * 0.42)), size = Math.round(big * 2);
    Object.assign(disc.style, { width: size + 'px', height: size + 'px', marginLeft: -big + 'px', marginTop: -big + 'px' }); disc.style.setProperty('--u', (big / half).toFixed(4));
    const at = p => soften(clamp(p / GROWN, 0, 1)) * 0.4 + clamp(p / GROWN, 0, 1) * 0.6; // even, with a soft start and stop
    const tie = (el, make, from, to, n) => { if (el) stops.push(follow(hero, el, [0, ...Array.from({ length: n + 1 }, (_, k) => mix(from, to, k / n)), 1].filter((p, k, a) => !k || p > a[k - 1]).map(p => ({ offset: p, ...make(p) })), ...PINNED)); };
    const open = p => grow(r0, R, at(p)) / R;
    tie(lens, p => ({ transform: `scale(${open(p).toFixed(5)})` }), 0, GROWN, 56);
    tie(world, p => ({ transform: `scale(${(1 / open(p)).toFixed(5)})` }), 0, GROWN, 56);
    tie(ring, p => ({ transform: `translate(-50%, -50%) scale(${(open(p) * R / r0).toFixed(4)})`, opacity: +(1 - soften(clamp(p / 0.3, 0, 1))).toFixed(3) }), 0, GROWN, 40);
    const flown = p => glide(clamp((p - FLY[0]) / (FLY[1] - FLY[0]), 0, 1)), wide = p => grow(grow(r0, big, at(p)), sr, flown(p));
    tie(disc, p => ({ transform: `translate(${mix(W / 2, sx, flown(p)).toFixed(2)}px, ${mix(cy, sy, flown(p)).toFixed(2)}px) scale(${(wide(p) / big).toFixed(5)})` }), 0, FLY[1], 72);
    tie(pic, p => ({ transform: `scale(${grow(Math.max(1, 286 / r0), 1, at(p)).toFixed(4)})` }), 0, GROWN, 32);
    const part = p => 0.5 - Math.cos(Math.PI * clamp(p / GROWN, 0, 1)) / 2;
    tie(L, p => ({ transform: `translateX(${(-58 * part(p)).toFixed(2)}vw)` }), 0, GROWN, 24);
    tie(Rr, p => ({ transform: `translateX(${(58 * part(p)).toFixed(2)}vw)` }), 0, GROWN, 24);
    soft.forEach(el => tie(el, p => ({ opacity: +(1 - soften(clamp(p / 0.2, 0, 1))).toFixed(3) }), 0, 0.2, 10));
    [hint, foot].forEach(el => tie(el, p => ({ opacity: +(1 - soften(clamp(p / 0.12, 0, 1))).toFixed(3) }), 0, 0.12, 8));
    tie(box, p => { const w = soften(clamp((p - WINDOW[0]) / (WINDOW[1] - WINDOW[0]), 0, 1)), u = glide(clamp((p - WINDOW[0]) / 0.16, 0, 1)); return { opacity: +w.toFixed(3), transform: `translateY(${((1 - u) * 44).toFixed(1)}px) scale(${fit.toFixed(4)})` }; }, WINDOW[0], WINDOW[0] + 0.16, 20);
    // The window's own copy takes over in one step, in the very same place
    stops.push(follow(hero, slot, [{ offset: 0, opacity: 0 }, { offset: LANDED - 0.001, opacity: 0 }, { offset: LANDED, opacity: 1 }, { offset: 1, opacity: 1 }], ...PINNED));
    stops.push(follow(hero, disc, [{ offset: 0, visibility: 'visible' }, { offset: LANDED + 0.012, visibility: 'visible' }, { offset: LANDED + 0.013, visibility: 'hidden' }, { offset: 1, visibility: 'hidden' }], ...PINNED));
  };
  // Which side of the lens we are on: the front can be clicked before, the window after.
  let b = { top: 0, h: 1 }, open = false, shut = false; measures.push(() => { b = spot(hero); });
  scrollJobs.push((y, vh) => {
    if (!on) return;
    const p = clamp((y - b.top) / Math.max(1, b.h - vh), 0, 1);
    if (p > 0.62 !== open) { open = !open; hero.classList.toggle('hz-open', open); }
    if (p > 0.53 !== shut) { shut = !shut; hero.classList.toggle('hz-shut', shut); }
    if (p > LANDED && !window.__hzOpen) { window.__hzOpen = true; window.dispatchEvent(new Event('nevio-portal')); }
  });
  let wait = 0; const later = () => { clearTimeout(wait); wait = setTimeout(setup, 120); };
  window.addEventListener('resize', later);
  if ('ResizeObserver' in window) new ResizeObserver(later).observe(box);
  if (reduce.addEventListener) reduce.addEventListener('change', setup);
  setup(); document.fonts.ready.then(setup);
  // Keyboard users who tab into the window are taken through the lens to it.
  $('.hero-head').addEventListener('focusin', () => { if (on && hero.getBoundingClientRect().top < -4) scrollTo(0, hero.getBoundingClientRect().top + scrollY); });
  win.addEventListener('focusin', () => { if (!on) return; const r = hero.getBoundingClientRect(), span = Math.max(1, r.height - innerHeight); if (-r.top / span < 0.74) scrollTo(0, r.top + scrollY + span * 0.8); });
})();

// ---- sections far from the screen are skipped, with their real heights (measured here) held, so the page never changes
// length. Never one that has a scroll animation inside (privacy, the pilot's steps, the collection, the pinned scenes):
// Chrome then ignored the mouse wheel about half the time (Dec 28, 2026). ----
(() => {
  if (!CSS.supports('content-visibility', 'auto')) return;
  const rooms = $$('.specimens, .sites, .pnet, .evidence, .inside, .team, .pilot'); let wide = 0, t = 0;
  const show = () => rooms.forEach(r => r.classList.remove('skip-far'));
  const soon = f => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 60));
  // One section at a time, each in its own idle moment, so measuring is never felt
  const hold = () => {
    if (innerWidth === wide) return; const w = wide = innerWidth; let k = 0;
    const next = () => {
      const r = rooms[k++]; if (!r || w !== wide) { root.classList.remove('first-look'); return; }
      r.classList.add('measuring'); const c = getComputedStyle(r), tall = r.getBoundingClientRect().height - parseFloat(c.borderTopWidth) - parseFloat(c.borderBottomWidth) - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom);
      r.style.setProperty('--tall', tall + 'px'); r.classList.remove('measuring'); r.classList.add('skip-far'); soon(next);
    };
    next();
  };
  window.addEventListener('load', () => document.fonts.ready.then(() => soon(hold)));
  window.addEventListener('resize', () => { if (innerWidth !== wide) { show(); clearTimeout(t); t = setTimeout(hold, 250); } });
})();

// ---- pictures are fetched and unpacked well before they are needed, so none pops in late ----
window.addEventListener('load', () => {
  if (!('IntersectionObserver' in window) || (navigator.connection && navigator.connection.saveData)) return;
  const ready = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; ready.unobserve(e.target);
    e.target.querySelectorAll('img[loading="lazy"]').forEach(im => { im.loading = 'eager'; if (im.decode) im.decode().catch(() => {}); }); }), { rootMargin: '2600px 0px' });
  $$('main > *, .t-foot').forEach(el => ready.observe(el));
});

// ---- hover effects wait while the page is moving: pictures passing under a still pointer must not react ----
(() => {
  const spots = $$('.salon-wall, .spec-grid, .people, .event-grid'); let still = 0, moving = false;
  window.addEventListener('scroll', () => {
    if (!moving) { moving = true; spots.forEach(x => x.classList.add('passing')); }
    clearTimeout(still); still = setTimeout(() => { moving = false; spots.forEach(x => x.classList.remove('passing')); }, 140);
  }, { passive: true });
})();
