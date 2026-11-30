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
};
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
  el.result.hidden = true;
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

async function predict(tensor, meta) {
  const imageName = session.inputNames.find((n) => /image/i.test(n)) || session.inputNames[0];
  const metaName = session.inputNames.find((n) => n !== imageName);
  const outName = session.outputNames[0];
  const out = await session.run({
    [imageName]: new ort.Tensor('float32', tensor, [1, INPUT, INPUT, 3]),
    [metaName]: new ort.Tensor('float32', meta, [1, 17]),
  }, [outName]);
  return Array.from(out[outName].data);
}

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
  try {
    if (!session) {
      if (!('WebAssembly' in window)) throw new Error('This browser cannot run the model (no WebAssembly).');
      await loadModel();
    }
    el.status.textContent = 'Scoring on this device';
    const s = current;
    const tensor = await tensorFor(s);
    const patient = readDetails();
    const t0 = performance.now();
    const photoOnly = await predict(tensor, encodeMetadata(UNKNOWN));
    const both = detailsGiven(patient);
    const withDetails = both ? await predict(tensor, encodeMetadata(patient)) : null;
    const ms = performance.now() - t0;
    if (current !== s) return;
    el.result.hidden = false;
    show('photo', photoOnly);
    const box = el.result.querySelector('[data-slot="details"]');
    if (withDetails) show('details', withDetails); else box.hidden = true;
    el.compare.textContent = withDetails
      ? 'Photo only, then with the details you entered. Same photo, same model.'
      : 'Photo only. Add patient details to see how they change the scores.';
    el.biopsy.textContent = `${s.biopsy} (${s.group.toLowerCase()})`;
    el.timing.textContent = `${both ? 'Two runs' : 'One run'} in ${(ms / 1000).toFixed(1)} s on this device. Nothing was uploaded.`;
    el.status.textContent = '';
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
