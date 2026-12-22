// Photo quality check, run before the model on a 256 px grey copy of the photo.
// From the research app's docs/js/quality.js (github.com/WangZi621/SkinCancer-AI, MIT, commit 3d79ac6),
// with the same thresholds, so a photo passes or fails here as it does there.
// It flags the things that most often spoil a dermoscopic photo: blur, poor exposure,
// low contrast and a photo smaller than the model's 380 px input.
//
// Two additions for dermatoscope photos, which often come with black around the round view:
// trimBlack() cuts off plain black bars before anything else sees the photo, and the light, contrast
// and focus measures leave out the black corners that remain. A photo with no black around it is
// measured exactly as before.

const SIDE = 256;
const BLACK = 24; // grey level: darker than this at the edge is surround, not skin

// Thresholds were set on the eight bundled ISIC samples and on blurred (6 px), darkened (35 %),
// overexposed (190 %) and flattened (25 % contrast) copies of them. Every original passes
// (sharpness 94 or more, brightness 137 to 191, contrast 23 or more) and every degraded copy
// fails its check (blurred 34 or less, dark 66 or less, bright 213 or more, flat 13 or less).
const LIMITS = {
  sharpness: 40, // variance of the Laplacian on the 256 px copy
  darkMean: 75,
  brightMean: 210,
  contrast: 16, // standard deviation of brightness
  minSide: 380,
};

function grey(bitmap) {
  const c = document.createElement('canvas');
  const s = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(8, Math.round(bitmap.width * s));
  const h = Math.max(8, Math.round(bitmap.height * s));
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const g = new Float32Array(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) g[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return { g, w, h };
}

/**
 * The photo without plain black bars around it (a phone held back from the lens, a wide USB camera).
 * Only rows and columns that are almost entirely black, from the edges inward, and only when that is
 * a real share of the frame. Returns the same bitmap when there is nothing to cut.
 */
export async function trimBlack(bitmap) {
  const { g, w, h } = grey(bitmap);
  const black = (n, at) => {
    let d = 0;
    for (let i = 0; i < n; i++) if (g[at(i)] < BLACK) d++;
    return d >= n * 0.98;
  };
  let left = 0, right = w, top = 0, bottom = h;
  while (left < right - 1 && black(h, (y) => y * w + left)) left++;
  while (right > left + 1 && black(h, (y) => y * w + right - 1)) right--;
  while (top < bottom - 1 && black(w, (x) => top * w + x)) top++;
  while (bottom > top + 1 && black(w, (x) => (bottom - 1) * w + x)) bottom--;
  const kept = ((right - left) * (bottom - top)) / (w * h);
  // leave a nearly full frame alone, and an almost wholly black one (lens cap, unlit) to the checks
  if (kept > 0.9 || right - left < w * 0.25 || bottom - top < h * 0.25) return bitmap;
  const sx = Math.floor((left * bitmap.width) / w);
  const sy = Math.floor((top * bitmap.height) / h);
  const sw = Math.min(bitmap.width, Math.ceil((right * bitmap.width) / w)) - sx;
  const sh = Math.min(bitmap.height, Math.ceil((bottom * bitmap.height) / h)) - sy;
  return createImageBitmap(bitmap, sx, sy, sw, sh);
}

// Black pixels joined to the edge of the photo: the corners around a round dermatoscope view.
// null when there is too little of it to matter, or so much that the photo itself is dark.
function surround(g, w, h) {
  const out = new Uint8Array(w * h);
  const todo = [];
  const push = (i) => { if (!out[i] && g[i] < BLACK) { out[i] = 1; todo.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  let n = 0;
  while (todo.length) {
    const i = todo.pop();
    const x = i % w, y = (i - x) / w;
    n++;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  return n > w * h * 0.05 && n < w * h * 0.75 ? out : null;
}

/** @returns {{ok: boolean, checks: Array<{key: string, label: string, ok: boolean, note: string}>, metrics: object}} */
export function checkPhoto(bitmap) {
  const { g, w, h } = grey(bitmap);
  const out = surround(g, w, h);

  let sum = 0, count = 0;
  for (let p = 0; p < g.length; p++) if (!out || !out[p]) { sum += g[p]; count++; }
  const mean = sum / count;
  let varSum = 0;
  for (let p = 0; p < g.length; p++) if (!out || !out[p]) varSum += (g[p] - mean) ** 2;
  const contrast = Math.sqrt(varSum / count);

  // Laplacian over the centre 80% (vignetted dermoscope edges would add false detail), and never
  // across the hard rim of a black surround, which would make a blurred photo look sharp
  const rim = (i) => out && (out[i] || out[i - 1] || out[i + 1] || out[i - w] || out[i + w]
    || out[i - 2] || out[i + 2] || out[i - 2 * w] || out[i + 2 * w]);
  const x0 = Math.round(w * 0.1);
  const y0 = Math.round(h * 0.1);
  const x1 = w - x0;
  const y1 = h - y0;
  let lsum = 0;
  let lsq = 0;
  let n = 0;
  for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++) {
    for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
      const i = y * w + x;
      if (rim(i)) continue;
      const lap = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i];
      lsum += lap;
      lsq += lap * lap;
      n++;
    }
  }
  const lmean = n ? lsum / n : 0;
  const sharpness = n ? lsq / n - lmean * lmean : 0;
  const minSide = Math.min(bitmap.width, bitmap.height);

  const checks = [
    {
      key: 'focus',
      label: 'In focus',
      ok: sharpness >= LIMITS.sharpness,
      note: 'The photo looks blurred. Hold the dermoscope still and retake it.',
    },
    {
      key: 'exposure',
      label: 'Exposure',
      ok: mean >= LIMITS.darkMean && mean <= LIMITS.brightMean,
      note: mean < LIMITS.darkMean ? 'The photo is too dark.' : 'The photo is too bright or washed out.',
    },
    {
      key: 'contrast',
      label: 'Contrast',
      ok: contrast >= LIMITS.contrast,
      note: 'There is very little contrast; the lesion may not stand out from the skin.',
    },
    {
      key: 'size',
      label: 'Resolution',
      ok: minSide >= LIMITS.minSide,
      note: `The photo is ${minSide} px on its short side; the model works at 380 px, so detail is lost.`,
    },
  ];
  return {
    ok: checks.every((c) => c.ok),
    checks,
    metrics: { sharpness: +sharpness.toFixed(1), mean: +mean.toFixed(1), contrast: +contrast.toFixed(1), minSide },
  };
}
