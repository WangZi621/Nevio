// The neural net beside the result. Everything drawn is from the run that produced the scores: each circle is a
// real unit with the number it put out, each line a real connection (the model's own weight times the number
// going in), and the small pictures are the photo's own feature maps. Only the strongest units fit, so each
// row says how many the layer has. The model runs too fast to watch, so the drawing replays the finished run;
// the result never waits for it.
import { feeds } from '/assets/nevio-model.js';

const B = 'model_1/efficientnetb4_fbn/efficientnetb4/';
const STAGES = [
  ['stem', B + 'stem_activation/mul_1_prequant'], ['b2', B + 'block2d_add/add_prequant'], ['b3', B + 'block3d_add/add_prequant'], ['b4', B + 'block4f_add/add_prequant'],
  ['b5', B + 'block5f_add/add_prequant'], ['b6', B + 'block6h_add/add_prequant'], ['top', B + 'top_activation/mul_1_prequant'],
];
// Dense layers: the output to read, and the names of the weights that lead into them in the model file.
export const DENSE = {
  m1: ['model_1/dense_10/mul_1_prequant', 'const_fold_opt__2904'], m2: ['model_1/dense_11/mul_1_prequant', 'const_fold_opt__2949'], m3: ['model_1/dense_12/mul_1_prequant', 'const_fold_opt__2942'],
  h1: ['model_1/dense_13/mul_1_prequant', 'const_fold_opt__2880'], h2: ['model_1/dense_14/mul_1_prequant', 'const_fold_opt__3097'], h3: ['model_1/dense_15/mul_1_prequant', 'const_fold_opt__2927'],
  out: [null, 'const_fold_opt__2734'],
};
const JOINED = 'model_1/concatenate_1/concat_prequant';
export const IMAGE_UNITS = 1792;
export const OUTPUTS = [...STAGES.map(([, name]) => name), ...Object.values(DENSE).map(([name]) => name).filter(Boolean), JOINED];

// ---------------------------------------------------------------- the numbers
// Keeps what the drawing needs from a run's outputs (`r`, by name): the strongest map of each image stage,
// and every number from the dense layers.
export function readLayers(r, meta, probs) {
  const maps = STAGES.map(([, name]) => {
    const { data, dims: [, count, h, w] } = r[name], n = h * w;
    let best = 0, top = -Infinity;
    for (let c = 0; c < count; c++) { let s = 0; for (let i = c * n; i < (c + 1) * n; i++) s += data[i]; if (s > top) { top = s; best = c; } }
    const map = data.slice(best * n, (best + 1) * n);
    let lo = Infinity, hi = -Infinity;
    for (const v of map) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return { w, h, count, channel: best, lo, hi, map };
  });
  const dense = { inputs: Float32Array.from(meta), joined: Float32Array.from(r[JOINED].data), out: Float32Array.from(probs) };
  for (const [k, [name]] of Object.entries(DENSE)) if (name) dense[k] = Float32Array.from(r[name].data);
  return { maps, dense };
}

export async function predictWithLayers(session, tensor, meta, more = []) {
  const out = session.outputNames[0], t0 = performance.now();
  const r = await session.run(feeds(session, tensor, meta), [out, ...new Set([...OUTPUTS, ...more])]);
  const ms = performance.now() - t0, probs = Array.from(r[out].data);
  return { r, probs, ms, net: readLayers(r, meta, probs) };
}

// ---------------------------------------------------------------- the connections
// The weights straight from the model file (ONNX is protobuf: tag, then a varint or a length and bytes), so
// they can't drift from the model that did the scoring.
export function readWeights(buffer) {
  const b = new Uint8Array(buffer), text = new TextDecoder();
  const wanted = new Set(Object.values(DENSE).flatMap(([, w]) => [w, `${w}_q`, `${w}_scale`]));
  const found = {};
  const walk = (from, to, visit) => {
    let at = from;
    const varint = () => { let v = 0, m = 1, x; do { x = b[at++]; v += (x & 127) * m; m *= 128; } while (x & 128); return v; };
    while (at < to) {
      const tag = varint(), field = Math.floor(tag / 8), wire = tag % 8;
      if (wire === 2) { const n = varint(); visit(field, at, at + n); at += n; }
      else if (wire === 0) visit(field, varint());
      else at += wire === 5 ? 4 : 8;
    }
  };
  walk(0, b.length, (f, s, e) => { if (f === 7) walk(s, e, (g, s2, e2) => { // model.graph
    if (g !== 5) return; // graph.initializer
    const t = { dims: [] };
    walk(s2, e2, (k, x, y) => {
      if (k === 1) { if (y === undefined) t.dims.push(x); else walk1(x, y, v => t.dims.push(v)); }
      else if (k === 8) t.name = text.decode(b.subarray(x, y));
      else if (k === 9) t.raw = [x, y];
    });
    if (wanted.has(t.name) && t.raw) found[t.name] = t;
  }); });
  function walk1(from, to, push) { let at = from; while (at < to) { let v = 0, m = 1, x; do { x = b[at++]; v += (x & 127) * m; m *= 128; } while (x & 128); push(v); } }
  const floats = t => new Float32Array(b.slice(...t.raw).buffer);
  const weights = {};
  for (const [k, [, name]] of Object.entries(DENSE)) {
    const q = found[`${name}_q`], scale = found[`${name}_scale`], plain = found[name], [rows, cols] = (q || plain || { dims: [] }).dims;
    if (q && scale) { const v = new Int8Array(b.slice(...q.raw).buffer), s = floats(scale); weights[k] = { rows, cols, at: (i, j) => v[i * cols + j] * s[j] }; }
    else if (plain) { const v = floats(plain); weights[k] = { rows, cols, at: (i, j) => v[i * cols + j] }; }
  }
  return weights;
}
let weights = null;
export const loadWeights = url => (weights ||= fetch(url).then(r => { if (!r.ok) throw new Error(); return r.arrayBuffer(); }).then(readWeights).catch(e => { weights = null; throw e; }));

// ---------------------------------------------------------------- the drawing
const INK = '#1C2A47', INK_2 = '#56647F', PULL = '#8C96AC', COBALT = [42, 82, 181], PAPER = [240, 245, 252];
const FONT = '"Host Grotesk", system-ui, sans-serif';
const FROM = { m1: 'inputs', m2: 'm1', m3: 'm2', h1: 'joined', h2: 'h1', h3: 'h2', out: 'h3' };
const NAMES = { m1: 'Patient network, first layer', m2: 'Patient network, second layer', m3: 'Patient network, last layer', joined: 'Photo numbers, joined with the patient numbers', h1: 'Combining layer 1', h2: 'Combining layer 2', h3: 'Combining layer 3' };
const CLASSES = [[0, 'Melanoma'], [2, 'Other cancer'], [1, 'Benign']];
const SITE_SLOTS = [6, 7, 8, 9, 10, 11, 12, 13], AGE_SLOTS = [2, 3, 4, 5], AGE_NAMES = ['<35', '35+', '50+', '65+'];
// When each part of the replay starts and ends, in ms.
const TIMES = { photo: [0, 250], maps: [200, 1300], inputs: [0, 300], m1: [350, 750], m2: [750, 1150], m3: [1150, 1550], pooled: [1300, 1550], h1: [1600, 2050], h2: [2050, 2500], h3: [2500, 2950], out: [2950, 3400] };
const END = 3400;

const mix = t => PAPER.map((p, i) => Math.round(p + (COBALT[i] - p) * t));
const shown = v => (Math.abs(v) >= 9.95 ? v.toFixed(0) : Math.abs(v) >= 0.995 ? v.toFixed(1) : v.toFixed(2)).replace(/^-/, '\u2212');
const long = v => v.toFixed(3).replace(/^-/, '\u2212');
const strongest = (values, n, from = 0, to = values.length) => Array.from({ length: to - from }, (_, i) => i + from).sort((a, b) => values[b] - values[a]).slice(0, n).sort((a, b) => a - b);

/**
 * canvas and read (a line of text under it). show(net, W) draws a run: net from predictWithLayers, plus the
 * photo and which details were left blank. replay() plays it again.
 */
export function networkPanel({ canvas, read, reduced }) {
  const ctx = canvas.getContext('2d'), idle = read.textContent;
  let run = null, W = null, nodes = [], edges = {}, size = { w: 0, h: 0 }, clock = END, raf = 0, picked = null, waiting = false;

  const inputs = () => {
    const v = run.net.dense.inputs, blank = run.blank;
    const group = AGE_SLOTS.find(i => v[i]) ?? 5, site = SITE_SLOTS.find(i => v[i]);
    return [[0, 'Sex', 'Sex (male is 1)', blank.sex], [1, 'Age', 'Age, scaled around the average', blank.age], [group, AGE_NAMES[group - 2], 'Age group', blank.age], [site ?? 6, 'Site', 'Body site', blank.site],
      [14, 'Size', 'Diameter in mm, divided by 50', blank.size], [15, 'Skin', 'Skin type, divided by 6', blank.skin], [16, 'Mole', 'Looks like a mole (unsure is 0.5)', blank.mole]];
  };

  // Where everything goes, for this width.
  function layout() {
    const w = canvas.clientWidth, narrow = w < 380, d = run.net.dense, max = {};
    if (!w) return false;
    const h = 588, dpr = Math.min(3, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    size = { w, h, split: Math.round(w * 0.43), narrow };
    for (const [k, v] of Object.entries(d)) max[k] = v.reduce((a, x) => Math.max(a, Math.abs(x)), 1e-6);
    nodes = [];
    const row = (layer, list, y, x0, x1, r, extra = () => ({})) => list.forEach((i, k) => nodes.push({ layer, i, y, r, x: x0 + (x1 - x0) * (list.length === 1 ? 0.5 : k / (list.length - 1)), v: d[layer][i], t: Math.max(0, d[layer][i]) / max[layer], ...extra(i, k) }));
    const L = size.split, r = narrow ? 13.5 : 15.5, right = w - (narrow ? 34 : 42);
    const ins = inputs(), ir = narrow ? 11 : 13;
    row('inputs', ins.map(x => x[0]), 56, L + ir + 2, w - ir - 2, ir, (i, k) => ({ tag: ins[k][1], name: ins[k][2], blank: ins[k][3], t: Math.min(1, Math.abs(d.inputs[i])) }));
    const four = narrow ? 3 : 4, eight = narrow ? 6 : 8;
    ['m1', 'm2', 'm3'].forEach((k, j) => row(k === 'm3' ? 'joined' : k, k === 'm3' ? strongest(d.joined, four, IMAGE_UNITS) : strongest(d[k], four), 120 + j * 62, L + r + 6, right - r, r));
    row('joined', strongest(d.joined, narrow ? 2 : 3, 0, IMAGE_UNITS), 244, 46 + r, L - r - 6, r);
    ['h1', 'h2', 'h3'].forEach((k, j) => row(k, strongest(d[k], eight), 326 + j * 68, r + 1, right - r, r));
    const third = w / 3;
    CLASSES.forEach(([i, name], k) => nodes.push({ layer: 'out', i, x: third * (k + 0.5), y: 536, r: 23, v: d.out[i], t: d.out[i], name }));
    connect();
    return true;
  }

  const at = (layer, part) => nodes.filter(n => n.layer === layer && (part === undefined || (n.i >= IMAGE_UNITS) === part));
  const value = (layer, i) => run.net.dense[layer][i];
  // One line per pair of drawn units: weight x number going in, which is what it adds to the unit's total.
  function connect() {
    edges = {};
    if (!W) return;
    const make = (key, sources, targets, offset = 0) => {
      const list = [];
      for (const a of sources) for (const b of targets) list.push({ a, b, c: W[key].at(a.i, b.i - offset) * value(a.layer, a.i) });
      const top = Math.max(1e-9, ...list.map(e => Math.abs(e.c)));
      for (const e of list) e.t = e.c / top;
      edges[key] = list.filter(e => Math.abs(e.t) > 0.04).sort((p, q) => Math.abs(p.t) - Math.abs(q.t));
    };
    make('m1', at('inputs'), at('m1')); make('m2', at('m1'), at('m2')); make('m3', at('m2'), at('joined', true), IMAGE_UNITS);
    make('h1', at('joined'), at('h1')); make('h2', at('h1'), at('h2')); make('h3', at('h2'), at('h3')); make('out', at('h3'), at('out'));
  }

  const part = key => { const [a, b] = TIMES[key]; return Math.min(1, Math.max(0, (clock - a) / (b - a))); };
  const when = n => (n.layer === 'joined' ? (n.i >= IMAGE_UNITS ? 'm3' : 'pooled') : n.layer);
  const label = (text, x, y, { align = 'left', color = INK_2, font = `11.5px ${FONT}` } = {}) => { ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; ctx.fillText(text, x, y); };

  function tile(m, x, y, s) {
    if (!m.img) {
      m.img = document.createElement('canvas'); m.img.width = m.w; m.img.height = m.h;
      const g = m.img.getContext('2d'), px = g.createImageData(m.w, m.h), span = m.hi - m.lo || 1;
      for (let i = 0; i < m.map.length; i++) { const t = (m.map[i] - m.lo) / span; px.data.set([...mix(t), 255], i * 4); }
      g.putImageData(px, 0, 0);
    }
    ctx.imageSmoothingEnabled = m.w > 48;
    ctx.drawImage(m.img, x, y, s, s);
  }

  function draw() {
    const { w, h, split: L } = size, g = run.net;
    ctx.clearRect(0, 0, w, h);
    const strong = picked && (e => e.a === picked || e.b === picked);
    // the photo and its maps
    label('Your photo', 0, 14, { color: INK, font: `500 12.5px ${FONT}` });
    label('Patient details', L + 2, 14, { color: INK, font: `500 12.5px ${FONT}` });
    ctx.globalAlpha = part('photo');
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(run.photo, 0, 24, 72, 72);
    if (!size.narrow) { label('380 \u00d7 380', 80, 46); label('pixels', 80, 61); }
    ctx.globalAlpha = 1;
    const gap = 5, s = Math.floor((L - 14 - 3 * gap) / 4), done = part('maps') * g.maps.length;
    g.maps.forEach((m, k) => {
      m.x = (k % 4) * (s + gap); m.y = 108 + Math.floor(k / 4) * (s + gap); m.s = s;
      ctx.globalAlpha = 0.15; ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(m.x + 0.5, m.y + 0.5, s - 1, s - 1);
      ctx.globalAlpha = Math.min(1, Math.max(0, done - k)); tile(m, m.x, m.y, s);
      if (picked === m) { ctx.globalAlpha = 1; ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(m.x, m.y, s, s); }
    });
    ctx.globalAlpha = 1;
    // from the last map to the photo's numbers: pooled, not weighted, so plain lines
    const last = g.maps[g.maps.length - 1], pool = part('pooled');
    ctx.strokeStyle = PULL; ctx.lineWidth = 1; ctx.globalAlpha = 0.7;
    if (pool) for (const n of at('joined', false)) { const x = last.x + s / 2, y = last.y + s + 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (n.x - x) * pool, y + (n.y - n.r - y) * pool); ctx.stroke(); }
    // connections
    for (const [key, list] of Object.entries(edges)) {
      const p = part(key); if (!p) continue;
      for (const e of list) {
        const mag = Math.abs(e.t), dim = strong ? (strong(e) ? 1 : 0.08) : 1;
        const y0 = e.a.y + e.a.r, y1 = e.b.y - e.b.r, x = e.a.x + (e.b.x - e.a.x) * Math.min(1, p * 1.25), y = y0 + (y1 - y0) * Math.min(1, p * 1.25);
        ctx.globalAlpha = (0.14 + 0.72 * mag) * dim; ctx.strokeStyle = e.c >= 0 ? `rgb(${COBALT})` : PULL; ctx.lineWidth = 0.6 + 2.6 * mag;
        ctx.beginPath(); ctx.moveTo(e.a.x, y0); ctx.lineTo(x, y); ctx.stroke();
        if (p < 0.8 && mag > 0.25) { ctx.globalAlpha = dim; ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 7); ctx.fill(); }
      }
    }
    ctx.globalAlpha = 1;
    // units, each with its own number
    for (const n of nodes) {
      const p = part(when(n)), on = n.layer === 'inputs' ? p : Math.min(1, Math.max(0, (p - 0.6) / 0.4)), t = Math.pow(Math.min(1, n.t), 0.8) * on;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 7);
      ctx.fillStyle = `rgb(${mix(t)})`; ctx.fill();
      ctx.lineWidth = n === picked ? 2.5 : 1; ctx.strokeStyle = n === picked ? INK : 'rgba(42, 82, 181, 0.45)';
      ctx.setLineDash(n.blank ? [2.5, 2.5] : []); ctx.stroke(); ctx.setLineDash([]);
      if (on) {
        const text = n.layer === 'out' ? `${Math.round(n.v * on * 100)}%` : shown(n.v * on);
        ctx.font = `500 ${n.layer === 'out' ? 15 : n.r < 13 ? 9.5 : 11}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = t > 0.7 ? '#FFFFFF' : INK;
        ctx.fillText(text, n.x, n.y + 0.5);
      }
      if (n.tag) label(n.tag, n.x, n.y - n.r - 6, { align: 'center', color: n.blank ? INK_2 : INK, font: `${size.narrow ? 10 : 11}px ${FONT}` });
      if (n.layer === 'out') label(n.name, n.x, n.y + n.r + 17, { align: 'center', color: INK, font: `500 12.5px ${FONT}` });
    }
    // how many units each layer really has
    for (const [y, count] of [[120, '256'], [182, '128'], [244, '64'], [326, '768'], [394, '384'], [462, '128']]) label(count, w, y + 4, { align: 'right' });
    label('1,792', 0, 248);
  }

  const tick = now => { raf = 0; clock = Math.min(END, now - tick.from); draw(); if (clock < END) raf = requestAnimationFrame(tick); };
  function play() {
    cancelAnimationFrame(raf); raf = 0;
    if (!layout()) return;
    if (reduced() || document.hidden) { clock = END; draw(); return; }
    clock = 0; tick.from = performance.now(); draw(); raf = requestAnimationFrame(tick);
  }

  // ---- picking a unit: its number, and what pushed it most among every unit before it
  const nameOf = (layer, i) => (layer === 'inputs' ? inputs().find(x => x[0] === i)?.[2] || 'another detail' : layer === 'joined' ? (i < IMAGE_UNITS ? `photo number ${(i + 1).toLocaleString('en-US')}` : `patient number ${i - IMAGE_UNITS + 1}`) : `unit ${i + 1} above`);
  function describe(n) {
    if (!n) return idle;
    if (n.map) return `Photo network, stage ${run.net.maps.indexOf(n) + 1} of 7: ${n.count.toLocaleString('en-US')} maps of ${n.w} \u00d7 ${n.h}. This is the strongest one; its numbers run from ${long(n.lo)} to ${long(n.hi)}.`;
    const all = run.net.dense;
    if (n.layer === 'inputs') return `${n.name}: ${long(n.v)}${n.blank ? '. Left blank, so the model uses a typical value.' : '.'}`;
    const head = n.layer === 'out' ? `${n.name}: ${(n.v * 100).toFixed(1)}%.` : n.layer === 'joined' ? `${n.i < IMAGE_UNITS ? `Photo number ${(n.i + 1).toLocaleString('en-US')} of 1,792` : `Patient number ${n.i - IMAGE_UNITS + 1} of 64`}: ${long(n.v)}.` : `${NAMES[n.layer]}, unit ${n.i + 1} of ${all[n.layer].length}: ${long(n.v)}.`;
    const key = n.layer === 'joined' ? (n.i < IMAGE_UNITS ? null : 'm3') : n.layer;
    if (!key || !W) return head;
    const from = key === 'm3' ? 'm2' : FROM[key], j = key === 'm3' ? n.i - IMAGE_UNITS : n.i;
    let best = 0, push = 0;
    all[from].forEach((x, i) => { const c = W[key].at(i, j) * x; if (Math.abs(c) > Math.abs(push)) { push = c; best = i; } });
    return `${head} Its biggest ${push >= 0 ? 'push up' : 'pull down'} came from ${nameOf(from, best)} (${push >= 0 ? '+' : ''}${long(push)}).`;
  }
  const pick = n => { if (n === picked) return; picked = n; read.textContent = describe(n); if (!raf) draw(); };
  const find = e => {
    if (!run) return null;
    const b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    let best = null, near = 1e9;
    for (const n of nodes) { const d = Math.hypot(n.x - x, n.y - y); if (d < n.r + 7 && d < near) { near = d; best = n; } }
    return best || run.net.maps.find(m => x >= m.x && x <= m.x + m.s && y >= m.y && y <= m.y + m.s) || null;
  };
  canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') pick(find(e)); });
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') pick(null); });
  canvas.addEventListener('click', e => pick(find(e)));
  // arrows move between units: left and right along a row, up and down between rows
  canvas.addEventListener('keydown', e => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (e.key === 'Escape') return pick(null);
    if (!step || !run) return;
    e.preventDefault();
    if (!picked || picked.map) return pick(nodes.find(n => n.layer === 'inputs'));
    const ys = [...new Set(nodes.map(n => n.y))].sort((a, b) => a - b), y = ys[Math.min(ys.length - 1, Math.max(0, ys.indexOf(picked.y) + step[0]))];
    const row = nodes.filter(n => n.y === y).sort((a, b) => a.x - b.x);
    pick(step[0] ? row.reduce((a, b) => (Math.abs(b.x - picked.x) < Math.abs(a.x - picked.x) ? b : a)) : row[Math.min(row.length - 1, Math.max(0, row.indexOf(picked) + step[1]))]);
  });

  // Plays once, the first time it is really on screen (on a phone it sits below the result).
  const seen = 'IntersectionObserver' in window ? new IntersectionObserver(es => { if (waiting && es.some(x => x.isIntersecting)) { waiting = false; play(); } }, { threshold: 0.35 }) : null;
  if (seen) seen.observe(canvas);
  if ('ResizeObserver' in window) new ResizeObserver(() => { if (run && canvas.clientWidth && canvas.clientWidth !== size.w) { picked = null; read.textContent = idle; if (layout()) draw(); } }).observe(canvas);

  return {
    show(next, connections) {
      if (run === next) { if (layout()) { clock = END; draw(); } return; } // back to a result already seen
      cancelAnimationFrame(raf); raf = 0; run = next; W = connections; picked = null; read.textContent = idle; clock = 0;
      if (layout()) draw();
      if (seen) { waiting = true; seen.unobserve(canvas); seen.observe(canvas); } else play();
    },
    connect(connections) { W = connections; if (run && layout() && !raf) draw(); }, // the weights arrived after the result
    replay: () => { if (run) { picked = null; read.textContent = idle; waiting = false; play(); } },
  };
}
