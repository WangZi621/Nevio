// The short "why" beside the result, in plain words. Every line comes from this photo's own run: the scores
// against the cutoffs, where the model looked, the photo alone against the photo with details, and how far each
// detail moved a score. The model was trained on photos and their biopsy results, never on named features, so
// nothing here may say it saw (or didn't see) a border, a color, or a network.
import { CANCER_REVIEW_CUTOFF, MELANOMA_CUTOFF, triage, unsureNote } from '../assets/nevio-model.js';
import { LEVEL_LABEL } from './records.js';

const pct = v => `${Math.round(v * 100)}%`;
const cancer = p => p[0] + p[2];
// A score just under a cutoff must not round up onto it: 27.6%, not "28%, under the 27.8% cutoff".
const under = (v, cutoff) => (Math.round(v * 100) / 100 >= cutoff ? `${(Math.floor(v * 1000) / 10).toFixed(1)}%` : pct(v));

// Which score the "why" follows: other skin cancer when that is the higher of the two, unless melanoma decided it.
const leading = (probs, level) => (level !== 'urgent' && probs[2] > probs[0] ? [2, 'other skin cancer'] : [0, 'melanoma']);

export function whyLevel(probs, alts = null) {
  const t = triage(probs, alts), mel = t.level === 'urgent' ? pct(probs[0]) : under(probs[0], MELANOMA_CUTOFF), sum = cancer(probs), both = sum < CANCER_REVIEW_CUTOFF ? under(sum, CANCER_REVIEW_CUTOFF) : pct(sum), review = pct(CANCER_REVIEW_CUTOFF);
  const extra = unsureNote(t);
  const main = t.level === 'urgent' ? `Melanoma scored ${mel}. At 27.8% or above, Nevio suggests an urgent referral.`
    : t.level === 'review' && !t.unsure ? `Melanoma scored ${mel}, under the 27.8% cutoff. But the two cancer scores add up to ${both}, and at ${review} or above Nevio suggests a review.`
      : `Melanoma scored ${mel}, under the 27.8% cutoff, and the two cancer scores add up to ${both}, under the ${review} for a review.`;
  return extra ? `${main} ${extra}` : main;
}

// Where the model's strongest areas sit. `map` is its own grid (12 x 12), 0 to 1, stretched over the photo: the
// cells that show as clearly blue, joined into areas, keeping the ones that hold a real share of the weight.
const HOT = 0.5, SHARE = 0.15, RIM = 0.17; // RIM: the outer two rows and columns
export function whereLooked({ values, width, height }) {
  const seen = new Set(), areas = [];
  for (let i = 0; i < values.length; i++) {
    if (values[i] < HOT || seen.has(i)) continue;
    const a = { w: 0, x: 0, y: 0, rim: 0 }, todo = [i];
    seen.add(i);
    while (todo.length) {
      const k = todo.pop(), cx = k % width, cy = Math.floor(k / width), w = values[k], x = (cx + 0.5) / width, y = (cy + 0.5) / height;
      a.w += w; a.x += w * x; a.y += w * y;
      if (Math.min(x, y, 1 - x, 1 - y) < RIM) a.rim += w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, n = ny * width + nx;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && !seen.has(n) && values[n] >= HOT) { seen.add(n); todo.push(n); }
      }
    }
    areas.push(a);
  }
  const all = areas.reduce((s, a) => s + a.w, 0), side = (v, lo, hi) => (v < 1 / 3 ? lo : v > 2 / 3 ? hi : '');
  const main = areas.filter(a => a.w >= all * SHARE).sort((a, b) => b.w - a.w).slice(0, 3).map(a => {
    const v = side(a.y / a.w, 'top', 'bottom'), h = side(a.x / a.w, 'left', 'right');
    return { name: v && h ? `the ${v} ${h} corner` : v ? `the ${v}` : h ? `the ${h} side` : 'the middle', rim: a.rim > a.w / 2 };
  });
  return { places: [...new Set(main.map(a => a.name))], rim: main.some(a => a.rim) };
}
const listed = l => (l.length < 2 ? l[0] : `${l.slice(0, -1).join(', ')}${l.length > 2 ? ',' : ''} and ${l[l.length - 1]}`);
function lookText(map) {
  const { places, rim } = whereLooked(map);
  if (!places.length) return 'Spread thinly over the whole photo, with no one place standing out.';
  return `Mostly on ${listed(places)} of the photo. ${rim ? 'Part of that is at the edge, so check it wasn\u2019t drawn to hair, a ruler, or the rim of the lens.' : 'Check that the blue is on the spot itself.'}`;
}

// The details added one at a time (engine-core.js detailSteps): how far each moved the score, in points.
export function moves(steps, k = 0) {
  return (steps || []).slice(1).map((s, i) => ({ label: s.label, by: Math.round(s.probs[k] * 100) - Math.round(steps[i].probs[k] * 100) }));
}
const quoted = m => `\u201c${m.label}\u201d`;
const biggest = (list, sign) => list.filter(m => m.by * sign >= 1).sort((a, b) => (b.by - a.by) * sign)[0];

/** Rows of [title, text]. `steps` arrives a moment after the scores; until then the last row says less. */
export function whyRows({ probs, photoOnly, given, alts = null, map, steps = null }) {
  const level = triage(probs, alts).level, alone = triage(photoOnly).level;
  const [k, name] = leading(probs, level);
  const rows = [
    ['The scores', whyLevel(probs, alts)],
    ['Where it looked', lookText(map)],
    ['The photo alone', `Melanoma ${pct(photoOnly[0])}, other skin cancer ${pct(photoOnly[2])}, benign ${pct(photoOnly[1])}: ${LEVEL_LABEL[alone]}.`],
  ];
  if (!given) rows.push(['The details', 'None were given, so this is from the photo alone.']);
  else {
    const from = pct(photoOnly[k]), to = pct(probs[k]), d = Math.round(probs[k] * 100) - Math.round(photoOnly[k] * 100);
    let text = Math.abs(d) < 1 ? `They left the ${name} score at ${to}.` : `They ${d > 0 ? 'raised' : 'lowered'} the ${name} score from ${from} to ${to}.`;
    const list = moves(steps, k), up = biggest(list, 1), down = biggest(list, -1);
    if (list.length > 1) {
      if (up) text += ` What raised it most: ${quoted(up)}, up ${up.by} point${up.by === 1 ? '' : 's'}.`;
      if (down) text += ` What lowered it most: ${quoted(down)}, down ${-down.by} point${down.by === -1 ? '' : 's'}.`;
    }
    rows.push(['The details', text]);
  }
  return rows;
}

// Skin types V and VI in the training photos, counted in December 2026 from the ISIC Archive's public records with
// the training split tools/photo-test rebuilds: 36,320 photos, 2,457 with a skin type recorded.
export const DARK_SKIN = 'Of the 36,320 photos Nevio learned from, 2,457 had a skin type recorded. Only 7 of those were type V or VI, and none of the 7 was a melanoma.';
// What that answer alone did to this case: the skin type is always the last detail added, so the run before it is
// the same case with the skin type left blank.
export function skinMoved(steps) {
  if (!steps || steps.length < 2) return '';
  const [before, now] = steps.slice(-2).map(s => Math.round(s.probs[0] * 100));
  return Math.abs(now - before) < 3 ? '' : `Here, that one answer moved the melanoma score from ${before}% to ${now}%, and there is almost nothing behind that change.`;
}
export const isDark = skin => skin === 5 || skin === 6;
