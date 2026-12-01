// Nevio live demo: the research model, running in this browser on eight public, biopsy-confirmed
// ISIC photos. No uploads: the only images it can score are the samples below.
//
// The model code (metadata encoding, resize, triage rule) is copied from the research app's
// docs/js/model.js (github.com/WangZi621/SkinCancer-AI, MIT, commit 3d79ac6) so the scores match
// the app and the outputs shown on the home page. Change both together.
import * as ort from './ort/ort.wasm.min.mjs';

const MODEL_URL = '/assets/model/nevio-research-v3.onnx';
const MODEL_MB = 21;
const RUNTIME_MB = 14;
const INPUT = 380;
const MELANOMA_CUTOFF = 0.278; // tuned on the 9,080 held-out images: 90.0% sensitivity, 81.5% specificity

// Output order from training: melanoma, benign, other skin cancer.
const SITES = ['anterior torso', 'head/neck', 'lateral torso', 'lower extremity', 'oral/genital', 'palms/soles', 'posterior torso', 'upper extremity'];
const AGE_MEAN = 58.41137842150485;
const AGE_SD = 16.797384722992433;
const AGE_FILL = 60;
const SIZE_FILL_MM = 6.1;

function encodeMetadata(p = {}) {
  const age = Number.isFinite(p.age) ? p.age : AGE_FILL;
  const v = new Float32Array(17);
  v[0] = p.sex === 'male' ? 1 : 0;
  v[1] = (age - AGE_MEAN) / AGE_SD;
  v[2] = age < 35 ? 1 : 0;
  v[3] = age >= 35 && age < 50 ? 1 : 0;
  v[4] = age >= 50 && age < 65 ? 1 : 0;
  v[5] = age >= 65 ? 1 : 0;
  const s = SITES.indexOf(p.site);
  if (s >= 0) v[6 + s] = 1;
  v[14] = (Number.isFinite(p.diameterMm) && p.diameterMm > 0 ? p.diameterMm : SIZE_FILL_MM) / 50;
  v[15] = (p.fitzpatrick >= 1 && p.fitzpatrick <= 6 ? p.fitzpatrick : 3) / 6;
  v[16] = p.melanocytic === 'yes' ? 1 : p.melanocytic === 'no' ? 0 : 0.5;
  return v;
}
const UNKNOWN = { sex: 'unknown', melanocytic: 'unsure' };

function readPixels(source) {
  const scale = Math.min(1, 4096 / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

// Bilinear resize with half-pixel centers, rounded like the uint8 training images. RGB, 0-255.
function resizeToInput({ width: sw, height: sh, data }, size) {
  const out = new Float32Array(size * size * 3);
  const sx = sw / size, sy = sh / size;
  const x0s = new Int32Array(size), x1s = new Int32Array(size), fxs = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    let fx = (x + 0.5) * sx - 0.5;
    if (fx < 0) fx = 0;
    let x0 = Math.floor(fx);
    if (x0 > sw - 1) x0 = sw - 1;
    x0s[x] = x0;
    x1s[x] = Math.min(x0 + 1, sw - 1);
    fxs[x] = fx - x0;
  }
  let o = 0;
  for (let y = 0; y < size; y++) {
    let fy = (y + 0.5) * sy - 0.5;
    if (fy < 0) fy = 0;
    let y0 = Math.floor(fy);
    if (y0 > sh - 1) y0 = sh - 1;
    const y1 = Math.min(y0 + 1, sh - 1), dy = fy - y0, r0 = y0 * sw * 4, r1 = y1 * sw * 4;
    for (let x = 0; x < size; x++) {
      const dx = fxs[x], a = r0 + x0s[x] * 4, b = r0 + x1s[x] * 4, c = r1 + x0s[x] * 4, d = r1 + x1s[x] * 4;
      for (let ch = 0; ch < 3; ch++) {
        const top = data[a + ch] + (data[b + ch] - data[a + ch]) * dx;
        const bot = data[c + ch] + (data[d + ch] - data[c + ch]) * dx;
        out[o++] = Math.round(top + (bot - top) * dy);
      }
    }
  }
  return out;
}

// Melanoma at or above the cutoff: refer urgently. Otherwise other skin cancer vs benign decides.
function triage([mel, ben, oth]) {
  if (mel >= MELANOMA_CUTOFF) return { level: 'urgent', title: 'Refer urgently' };
  if (oth >= ben) return { level: 'review', title: 'Refer for review' };
  return { level: 'routine', title: 'Routine follow-up' };
}

// Intermediate layers the research model exposes as extra outputs (app: tools/add_explain_outputs.py).
// Conv layers are NCHW: [1, channels, height, width].
const P = 'model_1/efficientnetb4_fbn/efficientnetb4/';
const LAYER = {
  stem: P + 'stem_activation/mul_1_prequant', b2: P + 'block2d_add/add_prequant', b3: P + 'block3d_add/add_prequant',
  b4: P + 'block4f_add/add_prequant', b5: P + 'block5f_add/add_prequant', b6: P + 'block6h_add/add_prequant',
  top: P + 'top_activation/mul_1_prequant', att: 'model_1/reshape_1/Reshape_prequant', gem: 'model_1/gem_pool/Pow_1',
  m1: 'model_1/dense_10/mul_1_prequant', m2: 'model_1/dense_11/mul_1_prequant', m3: 'model_1/dense_12/mul_1_prequant',
  cat: 'model_1/concatenate_1/concat_prequant', h1: 'model_1/dense_13/mul_1_prequant', h2: 'model_1/dense_14/mul_1_prequant',
  h3: 'model_1/dense_15/mul_1_prequant',
};
// The stages of the trace, in the order the model computes them. kind: map (feature maps), att, vec, in, meta, out.
const ROWS = [
  { label: 'Image branch, EfficientNet-B4', stages: [
    { key: 'in', kind: 'in', name: 'What it sees', dims: '380 x 380 x 3' },
    { key: 'stem', kind: 'map', name: 'Stem' }, { key: 'b2', kind: 'map', name: 'Block 2' }, { key: 'b3', kind: 'map', name: 'Block 3' },
    { key: 'b4', kind: 'map', name: 'Block 4' }, { key: 'b5', kind: 'map', name: 'Block 5' }, { key: 'b6', kind: 'map', name: 'Block 6' },
    { key: 'top', kind: 'map', name: 'Top' }, { key: 'att', kind: 'att', name: 'Where it looked', dims: '12 x 12, weighted by attention' },
    { key: 'gem', kind: 'vec', name: 'Pooled' },
  ] },
  { label: 'Patient branch', stages: [
    { key: 'meta', kind: 'meta', name: 'Patient details', dims: '17 numbers' },
    { key: 'm1', kind: 'vec', name: 'Dense' }, { key: 'm2', kind: 'vec', name: 'Dense' }, { key: 'm3', kind: 'vec', name: 'Dense' },
  ] },
  { label: 'Combined', stages: [
    { key: 'cat', kind: 'vec', name: 'Joined' }, { key: 'h1', kind: 'vec', name: 'Dense' }, { key: 'h2', kind: 'vec', name: 'Dense' },
    { key: 'h3', kind: 'vec', name: 'Dense' }, { key: 'out', kind: 'out', name: 'Three scores', dims: 'melanoma, other skin cancer, benign' },
  ] },
];
const RAMP = [[11, 28, 51], [20, 94, 120], [34, 181, 160], [125, 214, 106], [215, 242, 90], [255, 251, 214]];

// The eight samples and the patient details recorded for them in the ISIC Archive.
const SAMPLES = [
  { id: '5700648', biopsy: 'Melanoma in situ', group: 'Melanoma', by: 'Memorial Sloan Kettering Cancer Center', patient: { age: 65, sex: 'female', site: 'head/neck', melanocytic: 'yes' } },
  { id: '1464567', biopsy: 'Basal cell carcinoma', group: 'Other skin cancer', by: 'Memorial Sloan Kettering Cancer Center', patient: { age: 60, sex: 'female', site: 'upper extremity', melanocytic: 'unsure' } },
  { id: '9154271', biopsy: 'Basal cell carcinoma', group: 'Other skin cancer', by: 'Memorial Sloan Kettering Cancer Center', patient: { age: 70, sex: 'male', site: 'upper extremity', melanocytic: 'no' } },
  { id: '6249262', biopsy: 'Basal cell carcinoma', group: 'Other skin cancer', by: 'Memorial Sloan Kettering Cancer Center', patient: { age: 70, sex: 'male', site: 'upper extremity', melanocytic: 'no' } },
  { id: '3099700', biopsy: 'Seborrheic keratosis', group: 'Benign', by: 'Dr. Cristian Navarrete et al.', patient: { age: 30, sex: 'female', site: 'anterior torso', diameterMm: 8, melanocytic: 'unsure' } },
  { id: '9178598', biopsy: 'Seborrheic keratosis', group: 'Benign', by: 'Dr. Cristian Navarrete et al.', patient: { age: 60, sex: 'male', site: 'lateral torso', diameterMm: 3, melanocytic: 'unsure' } },
  { id: '8821098', biopsy: 'Seborrheic keratosis', group: 'Benign', by: 'Dr. Cristian Navarrete et al.', patient: { age: 60, sex: 'female', site: 'anterior torso', diameterMm: 5.4, melanocytic: 'unsure' } },
  { id: '6991057', biopsy: 'Seborrheic keratosis', group: 'Benign', by: 'Dr. Cristian Navarrete et al.', patient: { age: 50, sex: 'female', site: 'lower extremity', diameterMm: 3, melanocytic: 'unsure' } },
];

// ---------------------------------------------------------------- page
const $ = (s) => document.querySelector(s);
const el = {
  grid: $('#d-samples'), lens: $('#d-lens'), photo: $('#d-photo'), credit: $('#d-credit'),
  age: $('#d-age'), sex: $('#d-sex'), site: $('#d-site'), mole: $('#d-mole'), size: $('#d-size'), skin: $('#d-skin'),
  fill: $('#d-fill'), clear: $('#d-clear'), run: $('#d-run'), runLabel: $('#d-run-label'),
  status: $('#d-status'), bar: $('#d-progress'), result: $('#d-result'), compare: $('#d-compare'),
  word: $('#d-word'), biopsy: $('#d-biopsy'), timing: $('#d-timing'),
  trace: $('#d-trace'), rows: $('#d-rows'), skip: $('#d-skip'),
  tbar: $('#d-tbar'), tstep: $('#d-tstep'), rlabel: $('#d-rlabel'), nums: $('#d-nums'),
};
const fmt = (n) => n.toLocaleString('en-US');
let current = null;
let session = null;
let loading = null;
const tensors = new Map();

function pickSample(s, focus) {
  current = s;
  for (const b of el.grid.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === s.id));
  el.photo.src = `/img/specimens/ISIC_${s.id}.webp`;
  el.photo.alt = `Dermoscopic photo ISIC_${s.id} from the ISIC Archive`;
  el.credit.textContent = `ISIC_${s.id}, ${s.by}, CC BY 4.0. Biopsy result hidden until the model has run.`;
  writeDetails(s.patient); // the recorded details are the default, so a first click gets the full picture
  el.result.hidden = true;
  el.trace.hidden = true;
  el.status.textContent = '';
  if (focus) el.run.focus({ preventScroll: true });
}

for (const s of SAMPLES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.id = s.id;
  b.setAttribute('aria-pressed', 'false');
  b.setAttribute('aria-label', `Sample ISIC_${s.id}`);
  const img = document.createElement('img');
  img.src = `/img/specimens/ISIC_${s.id}.webp`;
  img.alt = '';
  img.width = 96;
  img.height = 96;
  img.loading = 'lazy';
  b.append(img);
  b.addEventListener('click', () => pickSample(s, false));
  el.grid.append(b);
}

function readDetails() {
  const p = {};
  const age = parseInt(el.age.value, 10);
  if (Number.isFinite(age) && age >= 1 && age <= 110) p.age = age;
  p.sex = el.sex.value || 'unknown';
  if (el.site.value) p.site = el.site.value;
  p.melanocytic = el.mole.value || 'unsure';
  const size = parseFloat(el.size.value);
  if (Number.isFinite(size) && size > 0 && size <= 100) p.diameterMm = size;
  const skin = parseInt(el.skin.value, 10);
  if (skin >= 1 && skin <= 6) p.fitzpatrick = skin;
  return p;
}
function detailsGiven(p) {
  const a = encodeMetadata(p), b = encodeMetadata(UNKNOWN);
  return a.some((v, i) => v !== b[i]);
}
function writeDetails(p) {
  el.age.value = p.age ?? '';
  el.sex.value = p.sex && p.sex !== 'unknown' ? p.sex : '';
  el.site.value = p.site ?? '';
  el.mole.value = p.melanocytic && p.melanocytic !== 'unsure' ? p.melanocytic : '';
  el.size.value = p.diameterMm ?? '';
  el.skin.value = p.fitzpatrick ?? '';
}
el.fill.addEventListener('click', () => { if (current) writeDetails(current.patient); });
el.clear.addEventListener('click', () => writeDetails({}));

async function fetchModel() {
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`The model did not download (HTTP ${res.status}).`);
  const total = Number(res.headers.get('content-length')) || MODEL_MB * 1048576;
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    el.bar.value = Math.min(1, loaded / total);
    el.status.textContent = `Downloading the model, ${(loaded / 1048576).toFixed(1)} of ${(total / 1048576).toFixed(1)} MB`;
  }
  const bytes = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.length; }
  return bytes;
}

function loadModel() {
  if (!loading) {
    loading = (async () => {
      ort.env.wasm.wasmPaths = '/assets/ort/';
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      el.bar.hidden = false;
      el.bar.value = 0;
      const bytes = await fetchModel();
      el.status.textContent = 'Preparing the model on this device';
      el.bar.removeAttribute('value');
      session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      el.bar.hidden = true;
      return session;
    })().catch((err) => { loading = null; el.bar.hidden = true; throw err; });
  }
  return loading;
}

async function tensorFor(s) {
  if (!tensors.has(s.id)) {
    const res = await fetch(`/img/demo/ISIC_${s.id}.jpg`);
    const bitmap = await createImageBitmap(await res.blob(), { imageOrientation: 'from-image' });
    tensors.set(s.id, resizeToInput(readPixels(bitmap), INPUT));
  }
  return tensors.get(s.id);
}

function feeds(tensor, meta) {
  const imageName = session.inputNames.find((n) => /image/i.test(n)) || session.inputNames[0];
  const metaName = session.inputNames.find((n) => n !== imageName);
  return {
    [imageName]: new ort.Tensor('float32', tensor, [1, INPUT, INPUT, 3]),
    [metaName]: new ort.Tensor('float32', meta, [1, 17]),
  };
}
async function predict(tensor, meta) {
  const outName = session.outputNames[0];
  const out = await session.run(feeds(tensor, meta), [outName]);
  return Array.from(out[outName].data);
}
// One forward pass that also returns every layer in LAYER.
async function trace(tensor, meta) {
  const outName = session.outputNames[0];
  const out = await session.run(feeds(tensor, meta), [...Object.values(LAYER), outName]);
  const layers = {};
  for (const [k, name] of Object.entries(LAYER)) layers[k] = { data: out[name].data, dims: out[name].dims };
  return { layers, probs: Array.from(out[outName].data) };
}

// ---------------------------------------------------------------- drawing the trace
function canvasFor(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// The four channels with the highest mean activation, each as a grayscale map.
function drawMaps(canvas, { data, dims }) {
  const [, C, H, W] = dims, n = H * W, means = new Float32Array(C);
  for (let c = 0; c < C; c++) { let sum = 0; const o = c * n; for (let i = 0; i < n; i++) sum += data[o + i]; means[c] = sum / n; }
  const ranked = Array.from(means.keys()).sort((a, b) => means[b] - means[a]), top = ranked.slice(0, 4);
  const ctx = canvas.getContext('2d'), half = canvas.width / 2, tile = canvasFor(W, H), tctx = tile.getContext('2d');
  ctx.imageSmoothingEnabled = H >= 48;
  top.forEach((c, k) => {
    const o = c * n; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { const v = data[o + i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const img = tctx.createImageData(W, H), span = hi - lo || 1;
    for (let i = 0; i < n; i++) { const g = Math.round(((data[o + i] - lo) / span) * 255); img.data.set([g, g, g, 255], i * 4); }
    tctx.putImageData(img, 0, 0);
    ctx.drawImage(tile, (k % 2) * half, Math.floor(k / 2) * half, half - 1, half - 1);
  });
  return ranked.slice(0, 8).map((c) => means[c]);
}
function rampAt(t) {
  const x = Math.min(0.9999, Math.max(0, t)) * (RAMP.length - 1), i = Math.floor(x), f = x - i;
  return RAMP[i].map((v, j) => Math.round(v + (RAMP[i + 1][j] - v) * f));
}
// The top layer's 12 x 12 maps weighted by the attention module, on the attention ramp, over the input.
function drawAttention(canvas, layers, tensor) {
  const [, C, H, W] = layers.top.dims, n = H * W, att = layers.att.data, top = layers.top.data, map = new Float32Array(n);
  for (let c = 0; c < C; c++) { const w = att[c], o = c * n; for (let i = 0; i < n; i++) map[i] += w * top[o + i]; }
  // Scale by the 10th to 98th percentile so one hot corner doesn't flatten the rest of the map.
  const sorted = Array.from(map).sort((x, y) => x - y);
  const lo = sorted[Math.floor(n * 0.1)], hi = sorted[Math.min(n - 1, Math.floor(n * 0.98))];
  const small = canvasFor(W, H), sctx = small.getContext('2d'), img = sctx.createImageData(W, H);
  for (let i = 0; i < n; i++) { const t = Math.min(1, Math.max(0, (map[i] - lo) / (hi - lo || 1))); img.data.set([...rampAt(t), Math.round(70 + t * 170)], i * 4); }
  sctx.putImageData(img, 0, 0);
  drawInput(canvas, tensor, 0.6);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
}
function drawInput(canvas, tensor, alpha = 1) {
  const src = canvasFor(INPUT, INPUT), sctx = src.getContext('2d'), img = sctx.createImageData(INPUT, INPUT);
  for (let i = 0, j = 0; i < INPUT * INPUT; i++, j += 3) img.data.set([tensor[j], tensor[j + 1], tensor[j + 2], 255], i * 4);
  sctx.putImageData(img, 0, 0);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#05080A';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = alpha;
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 1;
}
// A vector of activations as a strip of columns, one per unit, brightness by value.
function drawVector(canvas, values) {
  const ctx = canvas.getContext('2d'), N = values.length, w = canvas.width, h = canvas.height;
  let lo = Infinity, hi = -Infinity;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  ctx.fillStyle = '#05080A';
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x++) {
    const a = Math.floor((x / w) * N), b = Math.max(a + 1, Math.floor(((x + 1) / w) * N));
    let m = -Infinity;
    for (let i = a; i < b; i++) if (values[i] > m) m = values[i];
    const g = Math.round(40 + ((m - lo) / (hi - lo || 1)) * 215);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(x, 0, 1, h);
  }
}
function drawScores(canvas, probs) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height, order = [0, 2, 1], gap = 6, bh = (h - gap * 2) / 3;
  ctx.fillStyle = '#05080A';
  ctx.fillRect(0, 0, w, h);
  order.forEach((i, k) => {
    ctx.fillStyle = 'rgba(226,240,236,0.12)';
    ctx.fillRect(0, k * (bh + gap), w, bh);
    ctx.fillStyle = k === 0 ? '#D7F25A' : '#A5B2B0';
    ctx.fillRect(0, k * (bh + gap), Math.max(2, w * probs[i]), bh);
  });
}

const num = (v) => (v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(2);
const largest = (arr, k) => Array.from(arr).sort((a, b) => b - a).slice(0, k);
const maxOf = (arr) => { let m = -Infinity; for (const v of arr) if (v > m) m = v; return m; };
function meanRGB(tensor) {
  const s = [0, 0, 0];
  for (let i = 0; i < tensor.length; i += 3) { s[0] += tensor[i]; s[1] += tensor[i + 1]; s[2] += tensor[i + 2]; }
  return s.map((v) => v / (tensor.length / 3));
}

function buildTrace(result, tensor, meta) {
  el.rows.replaceChildren();
  const stages = [];
  for (const row of ROWS) {
    const r = document.createElement('div');
    r.className = 'tr-row';
    const label = document.createElement('p');
    label.className = 'tr-label';
    label.textContent = row.label;
    const list = document.createElement('div');
    list.className = 'tr-stages';
    for (const st of row.stages) {
      const fig = document.createElement('figure');
      fig.className = `tr-stage tr-${st.kind}`;
      const square = st.kind === 'map' || st.kind === 'att' || st.kind === 'in';
      const c = square ? canvasFor(160, 160) : canvasFor(240, 40);
      c.setAttribute('aria-hidden', 'true');
      const L = result.layers[st.key];
      let nums = [], note = '', peak = null;
      if (st.kind === 'map') { nums = drawMaps(c, L).map(num); note = 'mean activation of its 8 strongest channels'; peak = maxOf(L.data); }
      else if (st.kind === 'att') { drawAttention(c, result.layers, tensor); const a = result.layers.att.data; nums = largest(a, 8).map(num); note = `its 8 largest attention weights, of ${fmt(a.length)}`; peak = maxOf(a); }
      else if (st.kind === 'in') { drawInput(c, tensor); nums = meanRGB(tensor).map((v) => v.toFixed(1)); note = 'mean red, green and blue of the 380 x 380 input, 0 to 255'; }
      else if (st.kind === 'vec') { drawVector(c, L.data); nums = largest(L.data, 8).map(num); note = `its 8 largest of ${fmt(L.data.length)} values`; peak = maxOf(L.data); }
      else if (st.kind === 'meta') { drawVector(c, meta); nums = Array.from(meta).map(num); note = 'the 17 numbers the patient branch reads'; }
      else if (st.kind === 'out') { drawScores(c, result.probs); const [m, b, o] = result.probs; nums = [m, o, b].map((v) => `${(v * 100).toFixed(1)}%`); note = 'melanoma, other skin cancer, benign'; }
      let dims = st.dims;
      if (!dims && st.kind === 'map') dims = `${L.dims[2]} x ${L.dims[3]} x ${fmt(L.dims[1])}`;
      if (!dims && st.kind === 'vec') dims = `${fmt(L.data.length)} units`;
      const cap = document.createElement('figcaption');
      const b = document.createElement('b');
      b.textContent = st.name;
      const span = document.createElement('span');
      span.textContent = dims;
      cap.append(b, span);
      if (peak !== null) {
        const pk = document.createElement('span');
        pk.className = 'pk';
        pk.dataset.peak = String(peak);
        pk.textContent = 'peak 0.00';
        cap.append(pk);
      }
      fig.dataset.name = st.name;
      fig.dataset.dims = dims;
      fig.dataset.note = note;
      fig.dataset.nums = JSON.stringify(nums);
      fig.append(c, cap);
      list.append(fig);
      stages.push(fig);
    }
    r.append(label, list);
    el.rows.append(r);
  }
  return stages;
}

// Shows the stages one after another (the computing is already done): a progress bar and counter,
// the real numbers leaving each layer, and each layer's peak counting up. Skippable; instant with reduced motion.
const STEP_MS = 230;
let replay = null;
function showNumbers(fig, animate) {
  el.rlabel.textContent = `${fig.dataset.name}: ${fig.dataset.note}`;
  const vals = JSON.parse(fig.dataset.nums || '[]');
  el.nums.replaceChildren(...vals.map((v) => { const s = document.createElement('span'); s.textContent = v; return s; }));
  if (!animate) return;
  const spans = [...el.nums.children];
  let n = 0;
  const tick = setInterval(() => {
    n++;
    spans.forEach((sp, i) => { sp.textContent = n < 5 ? vals[i].replace(/[0-9]/g, () => String(Math.floor(Math.random() * 10))) : vals[i]; });
    if (n >= 5) clearInterval(tick);
  }, 36);
}
function countPeak(fig, animate) {
  const pk = fig.querySelector('.pk');
  if (!pk) return;
  const target = Number(pk.dataset.peak);
  if (!animate) { pk.textContent = `peak ${num(target)}`; return; }
  const t0 = performance.now();
  const frame = (t) => {
    const k = Math.min(1, (t - t0) / 420), e = 1 - Math.pow(1 - k, 3);
    pk.textContent = `peak ${num(target * e)}`;
    if (k < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function stepTo(stages, k, animate) {
  const fig = stages[k];
  fig.classList.add('on');
  el.tbar.style.transform = `scaleX(${(k + 1) / stages.length})`;
  el.tstep.textContent = `Layer ${k + 1} of ${stages.length}: ${fig.dataset.name}, ${fig.dataset.dims}`;
  showNumbers(fig, animate);
  countPeak(fig, animate);
}
function playTrace(stages) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.tbar.style.transform = 'scaleX(0)';
  return new Promise((resolve) => {
    const timers = [];
    const finish = () => {
      timers.forEach(clearTimeout);
      stages.forEach((s, k) => { s.classList.add('on'); countPeak(s, false); if (k === stages.length - 1) stepTo(stages, k, false); });
      el.skip.hidden = true;
      replay = null;
      resolve();
    };
    replay = finish;
    el.skip.hidden = reduce;
    if (reduce) return finish();
    stages.forEach((s, k) => timers.push(setTimeout(() => stepTo(stages, k, true), k * STEP_MS)));
    timers.push(setTimeout(finish, stages.length * STEP_MS + 300));
  });
}
el.skip.addEventListener('click', () => { if (replay) replay(); });

const pct = (p) => `${Math.round(p * 100)}%`;
function show(slot, probs) {
  const [mel, ben, oth] = probs;
  const box = el.result.querySelector(`[data-slot="${slot}"]`);
  box.hidden = false;
  for (const [k, v] of [['mel', mel], ['oth', oth], ['ben', ben]]) {
    box.querySelector(`[data-k="${k}"] .v`).textContent = pct(v);
    box.querySelector(`[data-k="${k}"] .fill`).style.width = `${Math.max(1, v * 100).toFixed(1)}%`;
  }
  const t = triage(probs);
  const w = box.querySelector('.t');
  w.textContent = t.title;
  w.className = `t t-${t.level}`;
  return t;
}

el.run.addEventListener('click', async () => {
  if (!current) return;
  el.run.disabled = true;
  el.result.hidden = true;
  if (replay) replay();
  try {
    if (!session) {
      if (!('WebAssembly' in window)) throw new Error('This browser cannot run the model (no WebAssembly).');
      await loadModel();
    }
    el.status.textContent = 'Running on this device';
    const s = current;
    const tensor = await tensorFor(s);
    const patient = readDetails();
    const both = detailsGiven(patient);
    const meta = encodeMetadata(both ? patient : UNKNOWN);
    const t0 = performance.now();
    const traced = await trace(tensor, meta);
    const photoOnly = both ? await predict(tensor, encodeMetadata(UNKNOWN)) : traced.probs;
    const withDetails = both ? traced.probs : null;
    const ms = performance.now() - t0;
    if (current !== s) return;
    el.status.textContent = '';
    el.trace.hidden = false;
    const stages = buildTrace(traced, tensor, meta);
    el.trace.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    await playTrace(stages);
    if (current !== s) return;
    el.result.hidden = false;
    show('photo', photoOnly);
    const box = el.result.querySelector('[data-slot="details"]');
    if (withDetails) show('details', withDetails); else box.hidden = true;
    el.compare.textContent = withDetails
      ? 'With the patient details above, then from the photo alone. Same photo, same model.'
      : 'From the photo alone. Reset the recorded details to see how they change the scores.';
    el.biopsy.textContent = `${s.biopsy} (${s.group.toLowerCase()})`;
    el.timing.textContent = `Computed in ${(ms / 1000).toFixed(1)} s on this device (${both ? 'two runs' : 'one run'}). The trace replays each layer so you can follow it. Nothing was uploaded.`;
    el.result.querySelector('h2').focus({ preventScroll: false });
  } catch (err) {
    el.status.textContent = `${err && err.message ? err.message : 'Something went wrong.'} Try again, or use a recent version of Chrome, Edge, Safari or Firefox.`;
  } finally {
    el.run.disabled = false;
    el.runLabel.textContent = 'Run the model again';
  }
});

pickSample(SAMPLES[0], false);
document.documentElement.classList.add('demo-ready');
