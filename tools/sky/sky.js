// ---- the page's light layer: no background canvas in this design; these names stay for the code that calls them ----
const band = $('#hero-card'), band2 = $('#band2'), hero = $('.hero');
const scanState = { light: 0, tlight: 0, wide: 0, twide: 0, drawing: false };
const gl = null;
function wake() {}
const restScan = () => 0;
function bloomAt() {}
// The page climbs through the sky: the cloud studies behind everything move with the scroll, slower than the page.
(() => {
  const img = $('.ground img'); if (!img || reduce.matches) return;
  let tick = false, span = 0, doc = 1;
  // Sizes are measured only when they change, never while scrolling.
  const measure = () => { span = Math.max(0, img.offsetHeight - innerHeight); doc = Math.max(1, document.documentElement.scrollHeight - innerHeight); move(); };
  const move = () => { tick = false; if (isLite()) return; img.parentNode.style.setProperty('--gp', (clamp(scrollY / doc, 0, 1) * span).toFixed(1)); };
  window.addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(move); } }, { passive: true });
  window.addEventListener('resize', measure);
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(document.body);
  window.addEventListener('nevio-lite', () => img.parentNode.style.removeProperty('--gp'));
  measure();
})();
// The painting bands drift a little slower than the page as it scrolls.
(() => {
  const bands = $$('.band-art'); if (!bands.length || reduce.matches) return;
  let tick = false;
  const move = () => {
    tick = false; if (isLite()) return;
    const vh = innerHeight, at = bands.map(b => b.getBoundingClientRect()); // read everything, then write
    bands.forEach((b, i) => { const r = at[i]; if (r.bottom < -50 || r.top > vh + 50) return; b.style.setProperty('--bp', ((r.top + r.height / 2 - vh / 2) * -0.14).toFixed(1)); });
  };
  window.addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(move); } }, { passive: true });
  move();
})();

// ---- the hero's focus lines: drawn once, converging on the product window ----
(() => {
  const svg = $('#speed'); if (!svg) return;
  const rnd = (i, k) => { const x = Math.sin(i * 91.7 + k * 271.3) * 43758.5453; return x - Math.floor(x); };
  const N = 150, out = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + (rnd(i, 1) - 0.5) * 0.05;
    const r1 = 113 + rnd(i, 2) * 14, r2 = 158 + rnd(i, 3) ** 0.7 * 92;
    out.push(`<line x1="${(Math.cos(a) * r2).toFixed(1)}" y1="${(Math.sin(a) * r2).toFixed(1)}" x2="${(Math.cos(a) * r1).toFixed(1)}" y2="${(Math.sin(a) * r1).toFixed(1)}" style="opacity:${(0.18 + rnd(i, 4) * 0.62).toFixed(2)}"/>`);
  }
  svg.innerHTML = out.join('');
  if (reduce.matches || !svg.animate) return;
  // Each line shoots in from the edge toward the lens, a few at a time: the one authored moment on the page.
  const lines = [...svg.children];
  lines.forEach(l => { const len = Math.hypot(l.x2.baseVal.value - l.x1.baseVal.value, l.y2.baseVal.value - l.y1.baseVal.value); l.style.strokeDasharray = `${len} ${len}`; l.style.strokeDashoffset = String(len); l._len = len; });
  window.addEventListener('nevio-entered', () => lines.forEach((l, i) => l.animate([{ strokeDashoffset: l._len }, { strokeDashoffset: 0 }], { duration: 700, delay: 80 + (i * 37 % 520), easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' })), { once: true });
})();

// ---- the case: whenever a detail changes the score, focus lines burst in around the lens and fade ----
(() => {
  const svg = $('#burst'); if (!svg) return;
  const rnd = (i, k) => { const x = Math.sin(i * 57.3 + k * 199.1) * 43758.5453; return x - Math.floor(x); };
  const N = 90, out = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + (rnd(i, 1) - 0.5) * 0.06, r1 = 48 + rnd(i, 2) * 4, r2 = 60 + rnd(i, 3) ** 0.8 * 26;
    out.push(`<line x1="${(Math.cos(a) * r2).toFixed(1)}" y1="${(Math.sin(a) * r2).toFixed(1)}" x2="${(Math.cos(a) * r1).toFixed(1)}" y2="${(Math.sin(a) * r1).toFixed(1)}"/>`);
  }
  svg.innerHTML = out.join('');
  const lines = [...svg.children];
  window.addEventListener('nevio-rescore', () => {
    if (reduce.matches || !svg.animate) return;
    lines.forEach((l, i) => l.animate([{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 0.25 + rnd(i, 4) * 0.6, transform: 'scale(1)', offset: 0.3 }, { opacity: 0, transform: 'scale(0.98)' }],
      { duration: 900, delay: (i * 13) % 160, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }));
  });
})();

// ---- the matchup: each new rival brings a burst of focus lines behind the big figure ----
(() => {
  const svg = $('#vs-lines'); if (!svg) return;
  const rnd = (i, k) => { const x = Math.sin(i * 33.7 + k * 151.9) * 43758.5453; return x - Math.floor(x); };
  const N = 70, out = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + (rnd(i, 1) - 0.5) * 0.08, c = Math.cos(a), s = Math.sin(a);
    const k1 = 1 + rnd(i, 2) * 0.12, k2 = 1.35 + rnd(i, 3) ** 0.8 * 0.75;
    out.push(`<line x1="${(c * 44 * k2).toFixed(1)}" y1="${(s * 28 * k2).toFixed(1)}" x2="${(c * 44 * k1).toFixed(1)}" y2="${(s * 28 * k1).toFixed(1)}"/>`);
  }
  svg.innerHTML = out.join('');
  const lines = [...svg.children];
  window.addEventListener('nevio-vs', () => {
    if (reduce.matches || !svg.animate) return;
    lines.forEach((l, i) => l.animate([{ opacity: 0, transform: 'scale(1.15)' }, { opacity: 0.3 + rnd(i, 4) * 0.55, transform: 'scale(1)', offset: 0.28 }, { opacity: 0, transform: 'scale(0.97)' }],
      { duration: 850, delay: (i * 11) % 140, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }));
  });
})();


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
  const foot = $('.site-foot');
  const vis = () => { const past = scrollY > innerHeight * 0.6, atFoot = foot && foot.getBoundingClientRect().top < innerHeight * 0.85; sign.classList.toggle('on', past && !atFoot); };
  window.addEventListener('scroll', vis, { passive: true }); vis();
})();

// ---- speed lines: wind streaks cross the sky while the page moves fast, and fade as it settles ----
(() => {
  if (reduce.matches || isLite()) return;
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'streaks'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('viewBox', '0 0 1000 1000'); svg.setAttribute('preserveAspectRatio', 'none');
  const rnd = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  const lines = [];
  for (let i = 0; i < 46; i++) {
    const l = document.createElementNS(NS, 'line'), x = rnd(i, 1) * 1000, y = rnd(i, 2) * 1000, len = 60 + rnd(i, 3) * 220;
    l.setAttribute('x1', x.toFixed(1)); l.setAttribute('x2', x.toFixed(1)); l.setAttribute('y1', y.toFixed(1)); l.setAttribute('y2', (y + len).toFixed(1));
    l.style.strokeWidth = (0.6 + rnd(i, 4) * 1.4).toFixed(2); l.style.opacity = (0.25 + rnd(i, 5) * 0.6).toFixed(2);
    svg.appendChild(l); lines.push({ l, y, len, k: 0.5 + rnd(i, 6) });
  }
  document.body.appendChild(svg);
  let lastY = scrollY, lastT = performance.now(), v = 0, raf = 0, shift = 0, shown = false;
  svg.style.display = 'none';
  const tick = t => {
    raf = 0; const dt = Math.max(8, t - lastT); lastT = t;
    const dy = scrollY - lastY; lastY = scrollY;
    v += ((dy / dt) - v) * 0.25; // px per ms, smoothed
    const a = isLite() ? 0 : Math.min(1, Math.max(0, (Math.abs(v) - 1.1) / 3));
    shift = (shift - dy * 0.6) % 1000;
    // Only touch the drawing while it shows: an invisible full-screen SVG still costs a repaint per frame.
    const show = a > 0.001;
    if (show !== shown) { svg.style.display = show ? '' : 'none'; shown = show; }
    if (!show) { if (Math.abs(v) > 0.05) raf = requestAnimationFrame(tick); return; }
    svg.style.opacity = a.toFixed(3);
    for (const s of lines) { const y = ((s.y + shift * s.k) % 1000 + 1000) % 1000; s.l.setAttribute('y1', y.toFixed(1)); s.l.setAttribute('y2', (y + s.len * (0.6 + a)).toFixed(1)); }
    if (a > 0.001 || Math.abs(v) > 0.05) raf = requestAnimationFrame(tick);
  };
  window.addEventListener('scroll', () => { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); } }, { passive: true });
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
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  [...art, ...heads].forEach(el => io.observe(el));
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
  const dec = s => Float32Array.from(s, ch => MAP_KEY.indexOf(ch) / 61);
  const given = id => {
    const pt = SPECIMENS[id].patient, bits = [pt.age, pt.sex, ((typeof SITE_WORDS !== 'undefined' && SITE_WORDS[pt.site]) || 'site not given').toLowerCase()];
    if (pt.diameterMm) bits.push(pt.diameterMm + ' mm');
    if (pt.melanocytic === 'yes') bits.push('looks like a mole'); else if (pt.melanocytic === 'no') bits.push('doesn\u2019t look like a mole');
    return bits.join(', ');
  };
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  const paint = s => {
    if (!s.b) return;
    const g = s.el.getContext('2d'), W = s.el.width, H = s.el.height, n = s.b.length, edge = s.p < 1 ? s.p * W : W;
    g.clearRect(0, 0, W, H);
    for (let x = 0; x < W; x++) {
      const arr = x < edge ? s.b : (s.a || s.b), i0 = Math.floor(x * n / W), i1 = Math.max(i0 + 1, Math.ceil((x + 1) * n / W));
      let v = 0; for (let i = i0; i < i1; i++) v = Math.max(v, arr[i] || 0);
      const [r, gg, bb] = ramp(v); g.fillStyle = `rgb(${r | 0},${gg | 0},${bb | 0})`; g.fillRect(x, 0, 1, H);
    }
    if (s.p > 0 && s.p < 1) { g.fillStyle = '#1E3E8E'; g.fillRect(Math.round(edge) - dpr(), 0, Math.round(2 * dpr()), H); }
  };
  const size = () => L.forEach(k => { const s = cv[k], w = s.el.clientWidth, h = s.el.clientHeight; s.el.width = Math.max(1, Math.round(w * dpr())); s.el.height = Math.max(1, Math.round(h * dpr())); paint(s); });
  const sweep = (k, to, dur, delay) => new Promise(res => {
    const s = cv[k]; s.a = s.b || to; s.b = to; s.p = 0;
    if (!dur || reduce.matches) { s.p = 1; paint(s); return res(); }
    setTimeout(() => { const t0 = performance.now(); const f = t => { s.p = Math.min(1, (t - t0) / dur); paint(s); if (s.p < 1) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }, delay || 0);
  });
  let shown = [0.82, 0.17, 0.02], anim = 0;
  let srT = 0;
  const scores = (p, w, motion) => {
    const tone = TONE[w] || 'review', from = shown.slice(); shown = p.slice();
    card.dataset.tone = tone; verdict.dataset.tone = tone;
    const changed = word.textContent !== w; word.textContent = w;
    // Screen readers hear the settled result once, not the numbers counting.
    clearTimeout(srT); srT = setTimeout(() => { const sr = $('#hp-sr'); if (sr) sr.textContent = `Melanoma ${Math.round(p[0] * 100)}%, benign ${Math.round(p[1] * 100)}%, other skin cancer ${Math.round(p[2] * 100)}%: ${w}.`; }, 1000);
    rows.forEach((li, i) => li.querySelector('.fill').style.setProperty('--v', p[i].toFixed(3)));
    cancelAnimationFrame(anim);
    if (!motion) { rows.forEach((li, i) => { li.querySelector('.hc-n').textContent = Math.round(p[i] * 100); }); return; }
    if (changed) { verdict.classList.remove('stamp'); void verdict.offsetWidth; verdict.classList.add('stamp'); }
    const t0 = performance.now();
    const f = t => { const k = Math.min(1, (t - t0) / 800), e = 1 - Math.pow(1 - k, 3); rows.forEach((li, i) => { li.querySelector('.hc-n').textContent = Math.round((from[i] + (p[i] - from[i]) * e) * 100); }); if (k < 1) anim = requestAnimationFrame(f); };
    anim = requestAnimationFrame(f);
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
  const setHead = id => {
    $('#hp-name').textContent = NAMES[id][0]; $('#hp-bx').textContent = `Biopsy-confirmed ${NAMES[id][1]}, ISIC Archive`; $('#hp-case').textContent = `Sample ISIC_${id}`;
    const im = new Image(); im.onload = () => { try { paintEye(im, id, map, 'tint'); } catch (e) {} }; im.src = `img/specimens/ISIC_${id}.webp`;
    [...pick.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  };
  const show = async (id, next, how) => {
    if (!D) return; const my = ++run;
    if (liveState === 'ready' && !LIVE[id]) { try { await compute(id); } catch (e) {} if (my !== run) return; }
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
  [...pick.children].forEach(b => {
    const im = new Image(); im.onload = () => { try { paintEye(im, b.dataset.id, b.querySelector('canvas'), 'tint'); } catch (e) {} }; im.src = `img/specimens/ISIC_${b.dataset.id}.webp`;
    b.addEventListener('click', () => { played = true; show(b.dataset.id, 'photo', 'quick').then(() => setTimeout(() => { if (cur === b.dataset.id && mode === 'photo') show(cur, 'details', 'add'); }, 700)); });
  });
  setHead(cur);
  fetch('assets/patient-network.json').then(r => r.ok ? r.json() : Promise.reject(r.status)).then(j => {
    D = {};
    const un = s => ({ m1: dec(s.m1), m2: dec(s.m2), m3: dec(s.m3), h1: dec(s.h1), h2: dec(s.h2), h3: dec(s.h3) });
    for (const [id, r] of Object.entries(j.runs)) D[id] = { img: dec(r.img), photo: un(r.photo), details: un(r.details) };
    size(); if (window.ResizeObserver) new ResizeObserver(size).observe($('#hp-layers'));
    const start = () => {
      card.classList.add('up');
      // On a laptop or desktop the real model loads and runs at once; on a phone it waits for a tap (about 35 MB).
      if (fine.matches && innerWidth >= 900 && !navigator.connection?.saveData && (!isLite() || document.documentElement.dataset.lite === 'size')) { show(cur, 'photo', 'instant'); beginLive(); return; }
      runBtn.hidden = false;
      if (reduce.matches || played) { show(cur, 'details', 'instant'); return; }
      show(cur, 'photo', 'instant'); setTimeout(() => { if (!played) show(cur, 'details', 'add'); }, 1500);
    };
    const go = () => { if ($('.hero').classList.contains('hz-on')) { card.classList.add('up'); if (window.__hzOpen) start(); else window.addEventListener('nevio-portal', start, { once: true }); } else start(); };
    if (document.documentElement.classList.contains('entered')) go(); else window.addEventListener('nevio-entered', go, { once: true });
  }).catch(() => card.classList.add('up'));
}, 0);

// ---- the painting under the pointer: its own ink shows through the cobalt print, and loose ink swarms around the pointer ----
setTimeout(() => {
  const heroEl = $('.hz-stage') || $('.hero'), color = $('.sky-color'), cvs = $('#swarm'); if (!heroEl || !cvs) return;
  if (!fine.matches || isLite()) return;
  // Where the pointer rests, the print develops into the painting itself (one style write a frame, at most).
  let px = 0, py = 0, pend = 0;
  const put = () => { pend = 0; if (isLite()) { heroEl.classList.remove('lit'); return; } heroEl.style.setProperty('--mx', px + 'px'); heroEl.style.setProperty('--my', py + 'px'); heroEl.classList.add('lit'); };
  heroEl.addEventListener('pointermove', e => { const r = heroEl.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; if (!pend) pend = requestAnimationFrame(put); }, { passive: true });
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
  const step = t => {
    raf = 0; g.clearRect(0, 0, W, H);
    const active = t - lastMove < 1400, R = 170; let moving = false;
    g.fillStyle = '#1E3E8E';
    for (const p of P) {
      if (active) {
        const dx = p.x - mx, dy = p.y - my, d = Math.hypot(dx, dy) || 1;
        if (d < R) { const f = (1 - d / R) * 1.4 * p.k; p.vx += (dx / d) * f * 0.6 + (-dy / d) * f * 1.6; p.vy += (dy / d) * f * 0.6 + (dx / d) * f * 1.6; }
      }
      p.vx += (p.hx - p.x) * 0.018; p.vy += (p.hy - p.y) * 0.018; p.vx *= 0.9; p.vy *= 0.9; p.x += p.vx; p.y += p.vy;
      const disp = Math.hypot(p.x - p.hx, p.y - p.hy);
      if (disp > 0.4 || Math.abs(p.vx) + Math.abs(p.vy) > 0.05) moving = true;
      if (disp > 1.2) { g.globalAlpha = Math.min(0.9, disp / 26); g.fillRect(p.x, p.y, p.sz, p.sz); }
    }
    g.globalAlpha = 1;
    if (active || moving) raf = requestAnimationFrame(step);
  };
  heroEl.addEventListener('pointermove', e => { if (isLite()) return; const r = heroEl.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; lastMove = performance.now(); if (!raf) raf = requestAnimationFrame(step); }, { passive: true });
  window.addEventListener('nevio-lite', () => { cancelAnimationFrame(raf); raf = 0; g.clearRect(0, 0, W, H); });
  const go = () => build(); if (art.complete && art.naturalWidth) go(); else art.addEventListener('load', go, { once: true });
  let rt = 0; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 200); });
}, 0);

// ---- anything that rises in shows at once when it takes keyboard focus ----
document.addEventListener('focusin', e => { const rv = e.target.closest && e.target.closest('.rv'); if (rv) rv.classList.add('in'); });

// ---- numbers count up the first time they are seen ----
(() => {
  if (reduce.matches || !('IntersectionObserver' in window)) return;
  const els = $$('.sites-read b, .pn-gain b, .freq, .facts h3, .facts dt, .people-n, .vs-grid figcaption b').filter(el => /\d/.test(el.textContent));
  const run = el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let node, target = null;
    while ((node = walker.nextNode())) if (/\d/.test(node.nodeValue)) { target = node; break; }
    if (!target) return;
    const final = target.nodeValue, m = final.match(/(\d[\d,]*\.?\d*)/); if (!m) return;
    const num = parseFloat(m[1].replace(/,/g, '')), dec = (m[1].split('.')[1] || '').length, t0 = performance.now(), D = 1200;
    const tick = t => {
      if (target.nodeValue !== last) return; // something else changed it; leave it
      const f = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - f, 3);
      last = target.nodeValue = final.replace(m[1], (num * e).toFixed(dec));
      if (f < 1) requestAnimationFrame(tick); else { target.nodeValue = final; if (region) region.removeAttribute('aria-busy'); }
    };
    const region = el.closest('[aria-live]'); if (region) region.setAttribute('aria-busy', 'true');
    let last = target.nodeValue = final.replace(m[1], (0).toFixed(dec));
    requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); run(e.target); } }), { rootMargin: '0px 0px -15% 0px' });
  els.forEach(el => io.observe(el));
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
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { wall.classList.add('hung'); io.disconnect(); } }, { rootMargin: '0px 0px -20% 0px' });
  io.observe(wall);
  const works = $$('.fw'); let tick = false;
  const move = () => { tick = false; if (isLite()) return; const r = wall.getBoundingClientRect(); if (r.bottom < -200 || r.top > innerHeight + 200) return; const c = (r.top + r.height / 2 - innerHeight / 2); works.forEach(w => w.style.setProperty('--sy', (c * parseFloat(w.dataset.s)).toFixed(1))); };
  window.addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(move); } }, { passive: true });
  move();
})();


// ---- the portal: scrolling the first screen goes through the lens. The headline parts, the painting comes closer,
// the lens grows until it fills the screen, and inside it the demo waits. Wide screens only; elsewhere the window sits below. ----
(() => {
  const hero = $('.hero'), stage = $('.hz-stage'), portal = $('#hz-portal'); if (!hero || !stage || !portal) return;
  // On weak or touch devices light mode keeps the hero still (the window sits below the headline, as on phones);
  // a big window that is light only for its size keeps the lens.
  const wideEnough = () => innerWidth >= 900 && innerHeight >= 620 && !reduce.matches && (!isLite() || document.documentElement.dataset.lite === 'size');
  const L = $('.hz-l'), Rr = $('.hz-r'), win = $('#hero-card'), map = $('#hz-map');
  const im = new Image(); im.onload = () => { try { paintEye(im, '5700648', map, 'tint'); } catch (e) {} }; im.src = 'img/specimens/ISIC_5700648.webp';
  const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, cl = (v, a, b) => Math.max(a, Math.min(b, v));
  let on = false, raf = 0, fit = 1, r0 = 120;
  const setup = () => {
    const want = wideEnough(); if (want !== on) { on = want; hero.classList.toggle('hz-on', on); }
    if (!on) { ['--cr', '--a', '--wo', '--do', '--ds'].forEach(k => hero.style.removeProperty(k)); return; }
    fitWin();
    // The lens sits under the headline and its buttons, never over them.
    // On short windows the lens shrinks to the room left below the buttons.
    const hb = $('.hz-on .hero-head').getBoundingClientRect().bottom - stage.getBoundingClientRect().top;
    r0 = Math.max(48, Math.min(innerWidth * 0.09, 132, (innerHeight - hb - 64) / 2));
    const lo = hb + r0 + 28;
    hero.style.setProperty('--cy', Math.round(Math.max(lo, Math.min(innerHeight - r0 - 64, Math.max(innerHeight * 0.6, lo)))) + 'px');
    frame();
  };
  // The window fits the room under the sticky header, measured again whenever its own height changes.
  const fitWin = () => {
    if (!on) return;
    const hh = ($('#site-head') || { offsetHeight: 72 }).offsetHeight, h = (win.closest('.hero-stage') || win).offsetHeight;
    fit = Math.min(1, (innerHeight - hh - 40) / Math.max(1, h));
    hero.style.setProperty('--fit', fit.toFixed(3)); hero.style.setProperty('--hh', hh + 'px');
  };
  if ('ResizeObserver' in window) new ResizeObserver(fitWin).observe(win.closest('.hero-stage') || win);
  const frame = () => {
    raf = 0; if (!on) return;
    const r = hero.getBoundingClientRect(), span = Math.max(1, r.height - innerHeight), p = cl(-r.top / span, 0, 1);
    const a = ease(cl(p / 0.55, 0, 1)), R = Math.hypot(innerWidth, innerHeight) * 0.75;
    hero.style.setProperty('--cr', (r0 + (R - r0) * a).toFixed(1) + 'px');
    hero.style.setProperty('--a', a.toFixed(4));
    hero.style.setProperty('--do', (1 - cl((p - 0.3) / 0.16, 0, 1)).toFixed(3));
    hero.style.setProperty('--ds', (1 + a * 1.1).toFixed(3));
    hero.style.setProperty('--wo', cl((p - 0.42) / 0.2, 0, 1).toFixed(3));
    if (p > 0.55 && !window.__hzOpen) { window.__hzOpen = true; window.dispatchEvent(new Event('nevio-portal')); }
  };
  window.addEventListener('scroll', () => { if (on && !raf) raf = requestAnimationFrame(frame); }, { passive: true });
  window.addEventListener('resize', setup);
  window.addEventListener('nevio-lite', setup);
  reduce.addEventListener && reduce.addEventListener('change', setup);
  setup();
  // Keyboard users who tab into the window are taken through the lens to it.
  $('.hero-head').addEventListener('focusin', () => { if (on && hero.getBoundingClientRect().top < -4) scrollTo(0, hero.getBoundingClientRect().top + scrollY); });
  win.addEventListener('focusin', () => { if (!on) return; const r = hero.getBoundingClientRect(), span = Math.max(1, r.height - innerHeight); if (-r.top / span < 0.66) scrollTo(0, r.top + scrollY + span * 0.7); });
})();
