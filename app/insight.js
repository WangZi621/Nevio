// Where the model looked, drawn over the photo. The map comes from the scoring run (see engine-core.js).
const RAMP = [[244, 248, 252], [210, 224, 244], [157, 185, 224], [92, 131, 200], [42, 82, 181], [30, 62, 142]];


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
