// The model at work: loading it, scoring, and reading the numbers inside it. No page here, so the same code
// runs in the background worker (engine-worker.js) or, on a browser without one, on the page itself.
// engine.js is what the rest of the app talks to.
import { loadModel, predict, feeds, encodeMetadata, SKIN_SCORED, UNKNOWN, unsureAlts } from '/assets/nevio-model.js';
import { MODEL_URL, RUNTIME } from './config.js';
import { SITES } from './records.js';

// ---------------------------------------------------------------- loading
let session = null, ready = null, tell = () => {};
let state = { phase: 'idle' }; // idle, start, download (loaded, total), prepare, ready
export const onState = f => { tell = f; f(state); };
const say = next => {
  // about 100 updates for a download, not one per chunk
  if (next.phase === 'download' && state.phase === 'download' && next.loaded < next.total && next.loaded - state.loaded < next.total / 100) return;
  state = next; tell(state);
};

export function prepare() {
  ready ||= (async () => {
    if (!('WebAssembly' in globalThis)) throw new Error('This browser cannot run Nevio (no WebAssembly). Use a recent Chrome, Edge, Safari or Firefox.');
    say({ phase: 'start' });
    // Fetched before the runtime starts: once started with a file missing, it can't be tried again.
    await Promise.all(RUNTIME.map(async u => { const res = await fetch(u); if (!res.ok) throw new Error('Part of Nevio did not download.'); await res.arrayBuffer(); }));
    session = await loadModel({ onProgress: (loaded, total) => say({ phase: 'download', loaded, total }), onPreparing: () => say({ phase: 'prepare' }) });
    say({ phase: 'ready' });
  })().catch(e => { ready = null; say({ phase: 'idle' }); throw e; });
  return ready;
}

// ---------------------------------------------------------------- scoring
// One run at a time. A new score is worth more than the extra runs of an old one, so those give way.
let line = Promise.resolve(), newest = 0;
const inTurn = f => { const mine = line.then(f, f); line = mine.catch(() => {}); return mine; };
const breath = () => new Promise(done => setTimeout(done, 0)); // lets a newer request be heard between runs

// Everything the result shows first: the scores with where the model looked and the numbers inside it, the
// photo on its own, and, if "looks like a mole" was left unsure, the scores for each answer.
export function score(tensor, details) {
  newest++;
  return inTurn(async () => {
    await prepare();
    const none = encodeMetadata(UNKNOWN), given = encodeMetadata(details).some((v, i) => v !== none[i]);
    const patient = given ? details : UNKNOWN;
    const main = await predictWithAttention(tensor, encodeMetadata(patient));
    const photoOnly = given ? await predict(session, tensor, none) : main.probs;
    return { ...main, given, photoOnly, alts: await unsureAlts(session, tensor, patient) };
  });
}

// The scores with the details added one at a time. Null if a newer score was asked for meanwhile.
export function steps(tensor, details, photoOnly, all) {
  const mine = newest;
  return inTurn(async () => { await prepare(); return detailSteps(tensor, details, photoOnly, all, () => mine !== newest); });
}

// ---------------------------------------------------------------- the numbers inside a run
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


export async function predictWithLayers(on, tensor, meta, more = []) {
  const out = on.outputNames[0], t0 = performance.now();
  const r = await on.run(feeds(on, tensor, meta), [out, ...new Set([...OUTPUTS, ...more])]);
  const ms = performance.now() - t0, probs = Array.from(r[out].data);
  return { r, probs, ms, net: readLayers(r, meta, probs) };
}

// Where the model looked: its last feature maps weighted by its attention module.
const TOP = 'model_1/efficientnetb4_fbn/efficientnetb4/top_activation/mul_1_prequant';
const ATT = 'model_1/reshape_1/Reshape_prequant';
async function predictWithAttention(tensor, meta) {
  const { r, probs, ms, net } = await predictWithLayers(session, tensor, meta, [TOP, ATT]);
  return { probs, map: attentionMap(r[TOP], r[ATT].data), net, ms };
}

function attentionMap({ data, dims }, weights) {
  const [, channels, height, width] = dims, n = height * width, sum = new Float32Array(n);
  for (let c = 0; c < channels; c++) {
    const w = weights[c], o = c * n;
    for (let i = 0; i < n; i++) sum[i] += w * data[o + i];
  }
  // scaled between the 10th and 98th percentile, so one hot corner doesn't flatten the rest
  const sorted = Array.from(sum).sort((a, b) => a - b);
  const lo = sorted[Math.floor(n * 0.1)], hi = sorted[Math.min(n - 1, Math.floor(n * 0.98))];
  return { width, height, values: sum.map(v => Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1)))) };
}

// ---------------------------------------------------------------- how each detail moved the scores
const siteWords = v => (SITES.find(([k]) => k === v) || [, v])[1];
const ROMAN = ['', 'I', 'II', 'III', 'IV'];

// The photo alone, then each detail the clinician gave. The last step is everything, already computed.
async function detailSteps(tensor, details, photoOnly, all, stop) {
  const added = [];
  if (details.melanocytic === 'yes' || details.melanocytic === 'no') added.push([`Looks like a mole: ${details.melanocytic}`, { melanocytic: details.melanocytic }]);
  const who = [Number.isFinite(details.age) ? `age ${details.age}` : '', details.sex === 'female' || details.sex === 'male' ? details.sex : ''].filter(Boolean).join(', ');
  if (who) added.push([who[0].toUpperCase() + who.slice(1), { age: details.age, sex: details.sex }]);
  if (details.site) added.push([siteWords(details.site), { site: details.site }]);
  if (Number.isFinite(details.diameterMm)) added.push([`${details.diameterMm} mm across`, { diameterMm: details.diameterMm }]);
  if (details.fitzpatrick <= SKIN_SCORED) added.push([`Skin type ${ROMAN[details.fitzpatrick]}`, { fitzpatrick: details.fitzpatrick }]);
  const steps = [{ label: 'Photo alone', probs: photoOnly }];
  let so = { ...UNKNOWN };
  for (let i = 0; i < added.length; i++) {
    const [label, part] = added[i];
    so = { ...so, ...part };
    await breath();
    if (stop()) return null;
    steps.push({ label, probs: i === added.length - 1 ? all : await predict(session, tensor, encodeMetadata(so)) });
  }
  return steps;
}

// ---------------------------------------------------------------- the connections between the layers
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
  const weights = {}; // what the page needs to look a weight up (see connections in network.js)
  for (const [k, [, name]] of Object.entries(DENSE)) {
    const q = found[`${name}_q`], scale = found[`${name}_scale`], plain = found[name], [rows, cols] = (q || plain || { dims: [] }).dims;
    if (q && scale) weights[k] = { rows, cols, q: new Int8Array(b.slice(...q.raw).buffer), scale: floats(scale) };
    else if (plain) weights[k] = { rows, cols, v: floats(plain) };
  }
  return weights;
}
export const weights = () => fetch(MODEL_URL).then(r => { if (!r.ok) throw new Error(); return r.arrayBuffer(); }).then(readWeights);
