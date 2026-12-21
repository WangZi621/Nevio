// The home page's hero window, the scoring itself: downloads the research model once (about 21 MB, with
// progress), then scores a sample photo, photo only and with the patient details recorded for it in the
// ISIC Archive, and returns the real outputs of the layers the window draws. It runs in a worker
// (hero-worker.js) so the page keeps scrolling while the model works; hero-live.js is the page's side.
// Same model, preprocessing and triage rule as the live demo (assets/demo.js) and the pilot app.
// Sample photos only: this module can score nothing but the eight ISIC samples below.
import { ort, loadModel, toTensor, encodeMetadata, UNKNOWN, triage, unsureAlts } from './nevio-model.js?v=20261222';

// Layers the research model exposes as extra outputs (see assets/demo.js).
const LAYER = {
  img: 'model_1/gem_pool/Pow_1',
  m1: 'model_1/dense_10/mul_1_prequant', m2: 'model_1/dense_11/mul_1_prequant', m3: 'model_1/dense_12/mul_1_prequant',
  h1: 'model_1/dense_13/mul_1_prequant', h2: 'model_1/dense_14/mul_1_prequant', h3: 'model_1/dense_15/mul_1_prequant',
};

// The patient details recorded for each sample in the ISIC Archive (as in assets/demo.js).
const PATIENT = {
  5700648: { age: 65, sex: 'female', site: 'head/neck', melanocytic: 'yes' },
  1464567: { age: 60, sex: 'female', site: 'upper extremity', melanocytic: 'unsure' },
  9154271: { age: 70, sex: 'male', site: 'upper extremity', melanocytic: 'no' },
  6249262: { age: 70, sex: 'male', site: 'upper extremity', melanocytic: 'no' },
  3099700: { age: 30, sex: 'female', site: 'anterior torso', diameterMm: 8, melanocytic: 'unsure' },
  9178598: { age: 60, sex: 'male', site: 'lateral torso', diameterMm: 3, melanocytic: 'unsure' },
  8821098: { age: 60, sex: 'female', site: 'anterior torso', diameterMm: 5.4, melanocytic: 'unsure' },
  6991057: { age: 50, sex: 'female', site: 'lower extremity', diameterMm: 3, melanocytic: 'unsure' },
};

let session = null;
const tensors = new Map();

export async function prepare({ onProgress, onPreparing } = {}) {
  if (!('WebAssembly' in globalThis)) throw new Error('This browser cannot run the model (no WebAssembly).');
  if (!session) session = await loadModel({ onProgress, onPreparing });
  return session;
}

async function tensorFor(id) {
  if (!PATIENT[id]) throw new Error('Not one of the samples.');
  if (!tensors.has(id)) {
    const res = await fetch(`/img/demo/ISIC_${id}.jpg`);
    if (!res.ok) throw new Error(`The sample photo did not load (HTTP ${res.status}).`);
    const bitmap = await createImageBitmap(await res.blob(), { imageOrientation: 'from-image' });
    tensors.set(id, toTensor(bitmap));
  }
  return tensors.get(id);
}

async function once(tensor, meta) {
  const imageName = session.inputNames.find((n) => /image/i.test(n)) || session.inputNames[0];
  const metaName = session.inputNames.find((n) => n !== imageName);
  const outName = session.outputNames[0];
  const out = await session.run({
    [imageName]: new ort.Tensor('float32', tensor, [1, 380, 380, 3]),
    [metaName]: new ort.Tensor('float32', meta, [1, 17]),
  }, [...Object.values(LAYER), outName]);
  const layers = {};
  for (const [k, name] of Object.entries(LAYER)) layers[k] = Float32Array.from(out[name].data);
  return { layers, probs: Array.from(out[outName].data) };
}

// Scores one sample both ways and returns the window's data: each layer scaled to 0..1 on one scale for
// both runs (so the two can be compared), the three scores, the suggestion and the time it took here.
// As in the live demo's side by side, the photo-only suggestion is the rule on its scores alone; the
// unsure-mole check applies to the run with the patient's details.
export async function run(id) {
  if (!session) throw new Error('The model is not loaded yet.');
  const t0 = performance.now();
  const tensor = await tensorFor(id), patient = PATIENT[id];
  const photo = await once(tensor, encodeMetadata(UNKNOWN));
  const details = await once(tensor, encodeMetadata(patient));
  const altsDetails = await unsureAlts(session, tensor, patient);
  const ms = performance.now() - t0;
  const runs = 2 + (altsDetails ? 2 : 0);
  const scaled = {};
  for (const k of Object.keys(LAYER)) {
    let max = 1e-9;
    for (const a of [photo.layers[k], details.layers[k]]) for (const v of a) if (Math.abs(v) > max) max = Math.abs(v);
    scaled[k] = [photo.layers[k].map((v) => Math.abs(v) / max), details.layers[k].map((v) => Math.abs(v) / max)];
  }
  const pack = (i, r, alts) => ({ m1: scaled.m1[i], m2: scaled.m2[i], m3: scaled.m3[i], h1: scaled.h1[i], h2: scaled.h2[i], h3: scaled.h3[i], p: r.probs.map(v => Math.round(v * 1000) / 1000), w: triage(r.probs, alts).title });
  return { img: scaled.img[0], photo: pack(0, photo, null), details: pack(1, details, altsDetails), ms, runs };
}
