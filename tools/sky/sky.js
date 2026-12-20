// ---- the starfield: one fixed canvas, still until the pointer or the page moves ----
// Faint printed stars by day, lit stars by night. Near the pointer the closest stars join into a
// constellation, the way a mole map joins spots; type "scan" for a wider reach. Nothing moves on its own.
const band = $('#lens-plate'), band2 = $('#band2'), hero = $('.hero');
const scanState = { mx: -9999, my: -9999, light: 0, tlight: 0, wide: 0, twide: 0, drawing: false };
const gl = (() => {
  const canvas = $('#scan'), ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return null; }
  let W = 0, H = 0, dpr = 1, stars = [];
  // Deterministic, so the sky is the same on every visit: a small hash instead of Math.random.
  const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2); W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    // A field three screens tall that drifts slower than the page, so stars sit at a depth.
    const n = Math.round(W * H * 3 / 6500); stars = [];
    for (let i = 0; i < n; i++) stars.push({ x: rnd(i, 1) * W, y: rnd(i, 2) * H * 3, r: 0.35 + rnd(i, 3) ** 3 * 1.5, a: 0.25 + rnd(i, 4) * 0.75 });
    draw();
  }
  function draw() {
    const light = document.documentElement.dataset.theme === 'light', s = scanState;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const off = (window.scrollY * 0.12) % (H * 3), R = 150 + s.wide * 190, near = [];
    const ink = light ? '33, 71, 214' : '226, 236, 255', link = light ? '33, 71, 214' : '169, 196, 255';
    for (const st of stars) {
      let y = st.y - off; if (y < -4) y += H * 3; if (y > H + 4) continue;
      const d = Math.hypot(st.x - s.mx, y - s.my), k = s.light * Math.max(0, 1 - d / R);
      const a = (light ? 0.16 : 0.55) * st.a + k * (light ? 0.7 : 0.45);
      ctx.fillStyle = `rgba(${ink}, ${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(st.x, y, st.r + k * 0.9, 0, Math.PI * 2); ctx.fill();
      if (k > 0.05) near.push([st.x, y, k]);
    }
    // Join each lit star to its nearest lit neighbours: a constellation drawn only where you look.
    ctx.lineWidth = 1;
    for (let i = 0; i < near.length; i++) {
      const p = near[i], ds = [];
      for (let j = 0; j < near.length; j++) if (j !== i) ds.push([Math.hypot(near[j][0] - p[0], near[j][1] - p[1]), j]);
      ds.sort((a, b) => a[0] - b[0]);
      for (const [d, j] of ds.slice(0, 2)) {
        if (j < i || d > 110) continue;
        ctx.strokeStyle = `rgba(${link}, ${(Math.min(p[2], near[j][2]) * (light ? 0.55 : 0.6)).toFixed(3)})`;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(near[j][0], near[j][1]); ctx.stroke();
      }
    }
  }
  size();
  return { size, draw };
})();
function frame() {
  const s = scanState, k = reduce.matches ? 1 : 0.16;
  s.light += (s.tlight - s.light) * k; s.wide += (s.twide - s.wide) * k;
  if (gl) gl.draw();
  if (Math.abs(s.tlight - s.light) > 0.004 || Math.abs(s.twide - s.wide) > 0.004) requestAnimationFrame(frame); else s.drawing = false;
}
function wake() { if (!scanState.drawing) { scanState.drawing = true; requestAnimationFrame(frame); } }
const restScan = () => 0;
function bloomAt() {}
window.addEventListener('nevio-theme', () => wake());
window.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  scanState.mx = e.clientX; scanState.my = e.clientY; scanState.tlight = 1; wake();
  // Looking through the lens: the moon shifts a little against the ring, the way a real lens does.
  const r = band.getBoundingClientRect();
  if (!reduce.matches && e.clientY < r.bottom + 80 && e.clientY > r.top - 80) {
    const dx = (e.clientX - (r.left + r.width / 2)) / r.width, dy = (e.clientY - (r.top + r.height / 2)) / r.height;
    band.style.setProperty('--px', (clamp(dx, -1, 1) * -10).toFixed(1) + 'px'); band.style.setProperty('--py', (clamp(dy, -1, 1) * -10).toFixed(1) + 'px');
  }
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => { scanState.tlight = 0; wake(); });
window.addEventListener('scroll', () => { if (gl) wake(); }, { passive: true });
window.addEventListener('resize', () => { if (gl) gl.size(); });

// ---- the hero's focus lines: drawn once, converging on the lens like a manga panel's focus ----
(() => {
  const svg = $('#speed'); if (!svg) return;
  const rnd = (i, k) => { const x = Math.sin(i * 91.7 + k * 271.3) * 43758.5453; return x - Math.floor(x); };
  const N = 150, out = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + (rnd(i, 1) - 0.5) * 0.05;
    const r1 = 178 + rnd(i, 2) * 26, r2 = 300 + rnd(i, 3) ** 0.7 * 210;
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

