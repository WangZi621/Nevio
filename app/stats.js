// Is Nevio working? The pilot's numbers, from case records (this device's, or every site's exports).
//
// Reference standard: the biopsy result where there is one, otherwise the dermatologist's diagnosis.
// Cases with neither are counted but left out of the accuracy figures.
//
//   Melanoma        Nevio's "Refer urgently" against melanoma            (the pilot's main measure)
//   Any skin cancer a referral (urgent or review) against any skin cancer
//   Clinicians      the same measures for the clinician's own first decision and their final one,
//                   so the pilot shows whether decisions got better with Nevio
//   Agreement       linear weighted kappa between a triage decision and the dermatologist's urgency
//
// Every proportion comes with a Wilson 95% interval, which behaves at small counts and at 0% or 100%.

import { LEVELS, PHOTO_SOURCES } from './records.js';

const SKIN_GROUPS = [['I and II', [1, 2]], ['III and IV', [3, 4]], ['V and VI', [5, 6]], ['Not given', [undefined]]];

export function truthOf(c) {
  const b = c.biopsy;
  if (b === 'melanoma') return { cls: 'melanoma', by: 'biopsy' };
  if (b === 'bcc' || b === 'scc' || b === 'other_cancer') return { cls: 'other', by: 'biopsy' };
  if (b === 'benign') return { cls: 'benign', by: 'biopsy' };
  if (c.derm_diagnosis === 'melanoma' || c.derm_diagnosis === 'other' || c.derm_diagnosis === 'benign') return { cls: c.derm_diagnosis, by: 'dermatologist' };
  return null;
}

// Wilson score interval for k of n.
export function wilson(k, n, z = 1.959963984540054) {
  if (!n) return { k, n, p: null, lo: null, hi: null };
  const p = k / n, z2 = z * z, d = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / d;
  return { k, n, p, lo: Math.max(0, centre - half), hi: Math.min(1, centre + half) };
}

// Sensitivity and specificity of a yes/no call against a yes/no truth.
export function binary(items, called, actual) {
  let tp = 0, fn = 0, tn = 0, fp = 0;
  for (const it of items) {
    const c = called(it), a = actual(it);
    if (c === null || c === undefined || a === null || a === undefined) continue;
    if (a) { if (c) tp++; else fn++; } else if (c) fp++; else tn++;
  }
  return { tp, fn, tn, fp, sens: wilson(tp, tp + fn), spec: wilson(tn, tn + fp) };
}

// Linear weighted kappa for pairs of triage levels (routine < review < urgent).
export function weightedKappa(pairs) {
  const K = LEVELS.length, idx = Object.fromEntries(LEVELS.map((l, i) => [l, i]));
  const m = Array.from({ length: K }, () => new Array(K).fill(0));
  let n = 0;
  for (const [a, b] of pairs) {
    if (!(a in idx) || !(b in idx)) continue;
    m[idx[a]][idx[b]]++; n++;
  }
  if (!n) return { kappa: null, n: 0, agree: null };
  const rows = m.map(r => r.reduce((s, v) => s + v, 0));
  const cols = LEVELS.map((_, j) => m.reduce((s, r) => s + r[j], 0));
  let po = 0, pe = 0, exact = 0;
  for (let i = 0; i < K; i++) {
    exact += m[i][i];
    for (let j = 0; j < K; j++) {
      const w = 1 - Math.abs(i - j) / (K - 1);
      po += (w * m[i][j]) / n;
      pe += (w * rows[i] * cols[j]) / (n * n);
    }
  }
  return { kappa: pe === 1 ? null : (po - pe) / (1 - pe), n, agree: exact / n }; // no spread, no kappa
}

// Was a triage decision right for what the spot turned out to be?
export function appropriate(level, cls) {
  if (!level || !cls) return null;
  if (cls === 'melanoma') return level === 'urgent';
  if (cls === 'other') return level !== 'routine';
  return level === 'routine';
}

const DECIDERS = [['nevio', 'nevio_suggestion'], ['first', 'clinician_first'], ['final', 'clinician_final']];

export function analyse(cases) {
  const items = cases.map(c => ({ c, t: truthOf(c) }));
  const known = items.filter(x => x.t);
  const classes = { melanoma: 0, other: 0, benign: 0 };
  for (const x of known) classes[x.t.cls]++;

  const per = (field, list) => ({
    melanoma: binary(list, x => (x.c[field] ? x.c[field] === 'urgent' : null), x => x.t.cls === 'melanoma'),
    cancer: binary(list, x => (x.c[field] ? x.c[field] !== 'routine' : null), x => x.t.cls !== 'benign'),
  });
  const deciders = Object.fromEntries(DECIDERS.map(([k, f]) => [k, per(f, known)]));

  // decisions the clinician changed after seeing Nevio
  const both = cases.filter(c => c.clinician_first && c.clinician_final);
  const changed = both.filter(c => c.clinician_first !== c.clinician_final);
  let better = 0, worse = 0, unknown = 0;
  for (const c of changed) {
    const t = truthOf(c);
    if (!t) { unknown++; continue; }
    const before = appropriate(c.clinician_first, t.cls), after = appropriate(c.clinician_final, t.cls);
    if (!before && after) better++; else if (before && !after) worse++;
  }
  const towardNevio = changed.filter(c => c.clinician_final === c.nevio_suggestion).length;

  // agreement with the dermatologist's view of how urgently the spot needed seeing
  const withDerm = cases.filter(c => LEVELS.includes(c.derm_urgency));
  const agreement = Object.fromEntries(DECIDERS.map(([k, f]) => [k, weightedKappa(withDerm.map(c => [c[f], c.derm_urgency]))]));

  // Nevio is built for dermatoscope photos; the ones taken without are counted apart.
  const byPhoto = PHOTO_SOURCES.map(([source, label]) => {
    const list = known.filter(x => x.c.photo_source === source);
    return { label, n: list.length, cases: cases.filter(c => c.photo_source === source).length, ...per('nevio_suggestion', list) };
  });

  const bySkin = SKIN_GROUPS.map(([label, types]) => {
    const list = known.filter(x => types.includes(x.c.skin_type));
    return { label, n: list.length, cases: cases.filter(c => types.includes(c.skin_type)).length, ...per('nevio_suggestion', list) };
  });

  return {
    total: cases.length,
    known: known.length,
    byBiopsy: known.filter(x => x.t.by === 'biopsy').length,
    byDerm: known.filter(x => x.t.by === 'dermatologist').length,
    awaiting: cases.length - known.length,
    classes,
    deciders,
    changes: { withBoth: both.length, changed: changed.length, better, worse, unknown, towardNevio },
    agreement,
    byPhoto,
    bySkin,
  };
}

// For display: "90.0% (95% CI 55.5 to 99.7), 9 of 10", or a plain count when there's too little to say.
export const MIN_N = 10;
export function describe(w) {
  if (!w || !w.n) return 'No cases yet';
  const pct = v => `${(v * 100).toFixed(1)}%`;
  if (w.n < MIN_N) return `${w.k} of ${w.n} (too few to estimate)`;
  return `${pct(w.p)} (95% CI ${(w.lo * 100).toFixed(1)} to ${(w.hi * 100).toFixed(1)}), ${w.k} of ${w.n}`;
}
