// What the clinician sees beyond the three scores, both from real runs on this device:
//   where the model looked: its last feature maps weighted by its attention module, over the photo
//   how each detail moved the scores: the model run again with the details added one at a time
import { predict, encodeMetadata, UNKNOWN } from '/assets/nevio-model.js';
import { predictWithLayers } from './network.js';
import { SITES } from './records.js';

const TOP = 'model_1/efficientnetb4_fbn/efficientnetb4/top_activation/mul_1_prequant';
const ATT = 'model_1/reshape_1/Reshape_prequant';
// paper to cobalt, the site's attention ramp
const RAMP = [[244, 248, 252], [210, 224, 244], [157, 185, 224], [92, 131, 200], [42, 82, 181], [30, 62, 142]];

// The scores, where the model looked, and the numbers inside it, all from one run.
export async function predictWithAttention(session, tensor, meta) {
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

const rampAt = t => {
  const x = Math.min(0.9999, t) * (RAMP.length - 1), i = Math.floor(x), f = x - i;
  return RAMP[i].map((v, j) => Math.round(v + (RAMP[i + 1][j] - v) * f));
};

// The photo, and over it (if `map`) the attention. The model sees the photo stretched to a square, so
// the map is stretched back over the whole photo.
export function drawLook(canvas, photo, map) {
  const s = Math.min(1, 900 / Math.max(photo.width, photo.height));
  canvas.width = Math.round(photo.width * s);
  canvas.height = Math.round(photo.height * s);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  if (!map) return;
  // the photo in gray, so the blue reads on any skin and ink
  ctx.globalCompositeOperation = 'saturation';
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'source-over';
  const small = document.createElement('canvas');
  small.width = map.width;
  small.height = map.height;
  const img = small.getContext('2d').createImageData(map.width, map.height);
  for (let i = 0; i < map.values.length; i++) {
    const t = map.values[i];
    img.data.set([...rampAt(0.35 + 0.65 * t), Math.round(215 * t * t * (3 - 2 * t))], i * 4); // clear where it mattered little
  }
  small.getContext('2d').putImageData(img, 0, 0);
  ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
}

const siteWords = v => (SITES.find(([k]) => k === v) || [, v])[1];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

/**
 * The scores with the details added one at a time: the photo alone, then each one the clinician gave.
 * The last step is everything, so it reuses the scores already computed.
 */
export async function detailSteps(session, tensor, details, photoOnly, all) {
  const added = [];
  if (details.melanocytic === 'yes' || details.melanocytic === 'no') added.push([`Looks like a mole: ${details.melanocytic}`, { melanocytic: details.melanocytic }]);
  const who = [Number.isFinite(details.age) ? `age ${details.age}` : '', details.sex === 'female' || details.sex === 'male' ? details.sex : ''].filter(Boolean).join(', ');
  if (who) added.push([who[0].toUpperCase() + who.slice(1), { age: details.age, sex: details.sex }]);
  if (details.site) added.push([siteWords(details.site), { site: details.site }]);
  if (Number.isFinite(details.diameterMm)) added.push([`${details.diameterMm} mm across`, { diameterMm: details.diameterMm }]);
  if (details.fitzpatrick) added.push([`Skin type ${ROMAN[details.fitzpatrick]}`, { fitzpatrick: details.fitzpatrick }]);
  const steps = [{ label: 'Photo alone', probs: photoOnly }];
  let so = { ...UNKNOWN };
  for (let i = 0; i < added.length; i++) {
    const [label, part] = added[i];
    so = { ...so, ...part };
    steps.push({ label, probs: i === added.length - 1 ? all : await predict(session, tensor, encodeMetadata(so)) });
  }
  return steps;
}
