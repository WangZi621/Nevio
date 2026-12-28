// The Nevio research model in the browser: preprocessing, the 17 patient numbers, the triage rule,
// loading and running. Shared by the live demo (assets/demo.js) and the pilot app (app/), so both
// score a photo exactly the same way.
//
// Copied from the research app's docs/js/model.js (github.com/WangZi621/SkinCancer-AI, MIT, commit
// 3d79ac6) so the scores match the app and the outputs shown on the home page. Change both together.
import * as ort from './ort/ort.wasm.min.mjs';

export { ort };

export const MODEL_URL = '/assets/model/nevio-research-v3.onnx';
export const MODEL_MB = 21;
export const RUNTIME_MB = 14;
export const INPUT = 380;
export const MELANOMA_CUTOFF = 0.278; // tuned on the 9,080 held-out images: 90.0% sensitivity, 81.5% specificity

// Output order from training: melanoma, benign, other skin cancer.
export const SITES = ['anterior torso', 'head/neck', 'lateral torso', 'lower extremity', 'oral/genital', 'palms/soles', 'posterior torso', 'upper extremity'];
export const AGE_MEAN = 58.41137842150485;
export const AGE_SD = 16.797384722992433;
export const AGE_FILL = 60;
export const SIZE_FILL_MM = 6.1;

// Skin types above this are kept as a note and scored as if left blank (Jason, December 28, 2026). Of the model's
// 36,320 training photos, 7 were marked type V or VI and none of those was a melanoma, so that answer swung the
// scores with nothing behind it: type VI took a real melanoma from 82% to 43% and a harmless spot from 2% to 95%.
export const SKIN_SCORED = 4;
export function encodeMetadata(p = {}) {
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
  v[15] = (p.fitzpatrick >= 1 && p.fitzpatrick <= SKIN_SCORED ? p.fitzpatrick : 3) / 6;
  v[16] = p.melanocytic === 'yes' ? 1 : p.melanocytic === 'no' ? 0 : 0.5;
  return v;
}
export const UNKNOWN = { sex: 'unknown', melanocytic: 'unsure' };

export function readPixels(source) {
  const scale = Math.min(1, 4096 / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  // A page canvas, or in a worker (the home page runs the model off the main thread) an OffscreenCanvas.
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(w, h);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

// Bilinear resize with half-pixel centers, rounded like the uint8 training images. RGB, 0-255.
export function resizeToInput({ width: sw, height: sh, data }, size) {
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

// Melanoma plus other skin cancer at or above this: at least Refer for review, so a spot the model
// gives a real chance of cancer is never called routine. Provisional (Dec 2026): it should be tuned on
// the 9,080 held-out images, which also gives the rule's own sensitivity and specificity.
export const CANCER_REVIEW_CUTOFF = 0.30;

function rule([mel, ben, oth]) {
  if (mel >= MELANOMA_CUTOFF) return { level: 'urgent', title: 'Refer urgently' };
  if (mel + oth >= CANCER_REVIEW_CUTOFF || oth >= ben) return { level: 'review', title: 'Refer for review' };
  return { level: 'routine', title: 'Routine follow-up' };
}

// The suggestion. Melanoma at or above its cutoff: refer urgently. Melanoma plus other skin cancer at
// or above CANCER_REVIEW_CUTOFF (or other skin cancer ahead of benign): refer for review. Otherwise
// routine follow-up.
// `alts` ({ yes, no }, from unsureAlts) is given when "looks like a mole" was left unsure. The model
// leans hard on that answer, so an unsure answer is a reason to refer: if either answer would refer,
// a routine result becomes Refer for review. `ifMole` is the melanoma score with "yes", when that
// would mean an urgent referral, so the app can tell the clinician.
export function triage(probs, alts = null) {
  const t = rule(probs);
  if (!alts) return t;
  const yes = rule(alts.yes), no = rule(alts.no);
  const out = { ...t };
  if (t.level === 'routine' && (yes.level !== 'routine' || no.level !== 'routine')) {
    out.level = 'review';
    out.title = 'Refer for review';
    out.unsure = true;
  }
  if (yes.level === 'urgent' && out.level !== 'urgent') out.ifMole = alts.yes[0];
  return out;
}

// When "looks like a mole" is unsure or not given, the scores with that answer as yes and as no.
// Null when it was answered.
export async function unsureAlts(session, tensor, patient = {}) {
  if (patient.melanocytic === 'yes' || patient.melanocytic === 'no') return null;
  return {
    yes: await predict(session, tensor, encodeMetadata({ ...patient, melanocytic: 'yes' })),
    no: await predict(session, tensor, encodeMetadata({ ...patient, melanocytic: 'no' })),
  };
}

// One line for the clinician when the mole answer changed the suggestion.
export function unsureNote(t) {
  const pc = (v) => `${Math.round(v * 100)}%`;
  const parts = [];
  if (t.unsure) parts.push('"Looks like a mole" was left unsure, and with a yes or no answer the scores point to a referral, so Nevio suggests Refer for review.');
  if (t.ifMole != null) parts.push(`If it does look like a mole, the melanoma score is ${pc(t.ifMole)}, which would mean Refer urgently.`);
  return parts.join(' ');
}


let loading = null;

// Downloads the model (about 21 MB) with progress, then prepares it on this device. Cached by the
// browser (and by the pilot app's service worker), so later runs start at once.
export function loadModel({ onProgress, onPreparing } = {}) {
  if (!loading) {
    loading = (async () => {
      ort.env.wasm.wasmPaths = '/assets/ort/';
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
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
        if (onProgress) onProgress(loaded, total);
      }
      const bytes = new Uint8Array(loaded);
      let at = 0;
      for (const c of chunks) { bytes.set(c, at); at += c.length; }
      if (onPreparing) onPreparing();
      return ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    })().catch((err) => { loading = null; throw err; });
  }
  return loading;
}

// A photo (ImageBitmap, image or canvas) as the model's 380 x 380 RGB input.
export const toTensor = (source) => resizeToInput(readPixels(source), INPUT);

export function feeds(session, tensor, meta) {
  const imageName = session.inputNames.find((n) => /image/i.test(n)) || session.inputNames[0];
  const metaName = session.inputNames.find((n) => n !== imageName);
  return {
    [imageName]: new ort.Tensor('float32', tensor, [1, INPUT, INPUT, 3]),
    [metaName]: new ort.Tensor('float32', meta, [1, 17]),
  };
}

// The three scores in training order: [melanoma, benign, other skin cancer].
export async function predict(session, tensor, meta) {
  const outName = session.outputNames[0];
  const out = await session.run(feeds(session, tensor, meta), [outName]);
  return Array.from(out[outName].data);
}
