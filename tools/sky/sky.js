// ---- the page's light layer: no background canvas in this design; these names stay for the code that calls them ----
const band = $('#lens-plate'), band2 = $('#band2'), hero = $('.hero');
const scanState = { light: 0, tlight: 0, wide: 0, twide: 0, drawing: false };
const gl = null;
function wake() {}
const restScan = () => 0;
function bloomAt() {}
// The hero's lens follows the pointer across the right of the sky and shows the ceiling painted beneath it.
// It rests where the layout puts it; scrolling away opens it a little wider. Nothing moves unless the visitor does.
(() => {
  const spot = $('.lens-spot'); if (!hero || !spot) return;
  let home = { x: 0, y: 0, r: 0 }, cur = null, tgt = null, raf = 0, over = false, open = 0;
  const measure = () => {
    const h = hero.getBoundingClientRect(), s = spot.getBoundingClientRect();
    home = { x: s.left - h.left + s.width / 2, y: s.top - h.top + s.height / 2, r: s.width / 2 };
    if (!over || !cur) { cur = { ...home }; tgt = { ...home }; }
    paint();
  };
  const paint = () => {
    hero.style.setProperty('--lx', cur.x.toFixed(1) + 'px'); hero.style.setProperty('--ly', cur.y.toFixed(1) + 'px');
    hero.style.setProperty('--lr', (home.r * (1 + open * 0.55)).toFixed(1) + 'px');
  };
  const step = () => {
    raf = 0; cur.x += (tgt.x - cur.x) * 0.16; cur.y += (tgt.y - cur.y) * 0.16; paint();
    if (Math.abs(tgt.x - cur.x) + Math.abs(tgt.y - cur.y) > 0.4) raf = requestAnimationFrame(step);
  };
  const go = () => { if (!raf) raf = requestAnimationFrame(step); };
  hero.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || reduce.matches || innerWidth <= 900) return;
    const h = hero.getBoundingClientRect(), r = home.r, x = e.clientX - h.left, y = e.clientY - h.top;
    over = true; tgt = { x: clamp(x, h.width * 0.55 + r * 0.4, h.width - r * 0.55), y: clamp(y, r + 96, h.height - r * 0.5 - 90) }; go();
  }, { passive: true });
  hero.addEventListener('pointerleave', () => { over = false; tgt = { ...home }; go(); });
  window.addEventListener('scroll', () => {
    if (reduce.matches) return;
    const o = clamp(scrollY / Math.max(1, hero.offsetHeight), 0, 1); if (Math.abs(o - open) < 0.002) return; open = o; paint();
  }, { passive: true });
  window.addEventListener('resize', measure); measure();
  if (document.fonts) document.fonts.ready.then(measure);
})();
// The page climbs through the sky: the cloud studies behind everything move with the scroll, slower than the page.
(() => {
  const img = $('.ground img'); if (!img || reduce.matches) return;
  let tick = false;
  const move = () => { tick = false; const span = img.offsetHeight - innerHeight, doc = document.documentElement.scrollHeight - innerHeight; img.parentNode.style.setProperty('--gp', (clamp(scrollY / Math.max(1, doc), 0, 1) * Math.max(0, span)).toFixed(1)); };
  window.addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(move); } }, { passive: true });
  window.addEventListener('resize', move); move();
})();
// The painting bands drift a little slower than the page as it scrolls.
(() => {
  const bands = $$('.band-art'); if (!bands.length || reduce.matches) return;
  let tick = false;
  const move = () => { tick = false; const vh = innerHeight; bands.forEach(b => { const r = b.getBoundingClientRect(); if (r.bottom < -50 || r.top > vh + 50) return; b.style.setProperty('--bp', ((r.top + r.height / 2 - vh / 2) * -0.14).toFixed(1)); }); };
  window.addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(move); } }, { passive: true });
  move();
})();

// ---- the hero's focus lines: drawn once, converging on the lens; they travel with it ----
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
  if (reduce.matches) return;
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
  let lastY = scrollY, lastT = performance.now(), v = 0, raf = 0, shift = 0;
  const tick = t => {
    raf = 0; const dt = Math.max(8, t - lastT); lastT = t;
    const dy = scrollY - lastY; lastY = scrollY;
    v += ((dy / dt) - v) * 0.25; // px per ms, smoothed
    const a = Math.min(1, Math.max(0, (Math.abs(v) - 1.1) / 3));
    svg.style.opacity = a.toFixed(3);
    shift = (shift - dy * 0.6) % 1000;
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

// ---- the hero card: the real case, photo only, then with the patient's details, played once ----
(() => {
  const card = $('#hero-card'); if (!card) return;
  const STATES = { pt: { mel: 6, ben: 18, oth: 75, word: 'Refer for review', tone: 'review', why: 'Photo only, no details given' },
                   dt: { mel: 82, ben: 17, oth: 2, word: 'Refer urgently', tone: 'urgent', why: '65, female, head or neck, looks like a mole' } };
  const rows = { mel: card.querySelector('[data-k="mel"]'), ben: card.querySelector('[data-k="ben"]'), oth: card.querySelector('[data-k="oth"]') };
  const verdict = card.querySelector('.hc-verdict'), word = verdict.querySelector('strong'), why = verdict.querySelector('.hc-why');
  const btns = card.querySelectorAll('[data-hc]');
  let shown = { mel: 82, ben: 17, oth: 2 }, anim = 0;
  const show = (key, motion) => {
    const st = STATES[key];
    btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.hc === key)));
    for (const k of ['mel', 'ben', 'oth']) rows[k].querySelector('.fill').style.setProperty('--v', (st[k] / 100).toFixed(2));
    card.dataset.tone = st.tone; verdict.dataset.tone = st.tone; word.textContent = st.word; why.textContent = st.why;
    const from = { ...shown }; shown = { mel: st.mel, ben: st.ben, oth: st.oth };
    cancelAnimationFrame(anim);
    if (!motion) { for (const k in rows) rows[k].querySelector('.hc-n').textContent = st[k]; return; }
    verdict.classList.remove('stamp'); void verdict.offsetWidth; verdict.classList.add('stamp');
    const t0 = performance.now(), D = 1100;
    const tick = t => {
      const f = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - f, 3);
      for (const k in rows) rows[k].querySelector('.hc-n').textContent = Math.round(from[k] + (st[k] - from[k]) * e);
      if (f < 1) anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  };
  btns.forEach(b => b.addEventListener('click', () => show(b.dataset.hc, !reduce.matches)));
  // The map is the model's real view of this photo, drawn in cobalt; the photo itself never shows here.
  const map = card.querySelector('.hc-map'), im = new Image();
  im.onload = () => { try { paintEye(im, '5700648', map, 'tint'); } catch (e) {} };
  im.src = 'img/specimens/ISIC_5700648.webp';
  const play = () => {
    if (reduce.matches) { card.classList.add('up'); return; }
    shown = { mel: 0, ben: 0, oth: 0 };
    for (const k in rows) rows[k].querySelector('.fill').style.setProperty('--v', 0);
    card.classList.add('up');
    setTimeout(() => show('pt', true), 350);
    setTimeout(() => show('dt', true), 2300);
  };
  if (document.documentElement.classList.contains('entered')) play(); else window.addEventListener('nevio-entered', play, { once: true });
})();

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
      if (f < 1) requestAnimationFrame(tick); else target.nodeValue = final;
    };
    let last = target.nodeValue = final.replace(m[1], (0).toFixed(dec));
    requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); run(e.target); } }), { rootMargin: '0px 0px -15% 0px' });
  els.forEach(el => io.observe(el));
})();

// ---- prints and objects tilt a little toward the pointer ----
(() => {
  if (reduce.matches || !fine.matches) return;
  $$('.plate-art img, .plaque img, .medallion, .hc-map, .people .face').forEach(el => {
    el.classList.add('tilt');
    el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(); el.style.setProperty('--tx', (((e.clientX - r.left) / r.width - 0.5) * 10).toFixed(2) + 'deg'); el.style.setProperty('--ty', (((e.clientY - r.top) / r.height - 0.5) * -10).toFixed(2) + 'deg'); });
    el.addEventListener('pointerleave', () => { el.style.setProperty('--tx', '0deg'); el.style.setProperty('--ty', '0deg'); });
  });
})();
