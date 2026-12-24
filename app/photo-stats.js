// The photo test's numbers and its export: do clinicians choose better after seeing Nevio's answer?
//
// Each clinician answers every photo twice, before and after Nevio, on one scale from 1 to 6:
//   1 don't refer, sure   2 don't refer, fairly sure   3 don't refer, leaning
//   4 refer, leaning      5 refer, fairly sure         6 refer, sure
// So 4 or more is a referral, and how sure they were gives the AUC.
//
//   Cancers referred    the share of the cancer photos a clinician refers (sensitivity)
//   Harmless spared     the share of the benign photos a clinician doesn't refer (specificity)
//   AUC                 how often a cancer gets a higher answer than a benign spot, ties counting half
//
// Each figure is worked out per clinician, then averaged. The 95% interval redraws both the clinicians and
// the photos (a two-way bootstrap), since another group of either would give different numbers. The random
// numbers are seeded, so the same answers always give the same interval.
import { parseCsv } from './records.js';

export const REFER_FROM = 4;
export const refers = v => v >= REFER_FROM;
export const MIN_READERS = 5; // below this, an interval says little about other clinicians
export const ROLES = [['physician', 'Physician'], ['np', 'Nurse practitioner'], ['pa', 'Physician assistant'], ['trainee', 'Resident or student'], ['other', 'Other clinical role']];
export const FIELDS = [['family', 'Family medicine'], ['internal', 'Internal medicine'], ['pediatrics', 'Pediatrics'], ['dermatology', 'Dermatology'], ['other', 'Something else']];
export const YEARS = [['0-4', 'Under 5'], ['5-14', '5 to 14'], ['15+', '15 or more']];
export const SCOPE_USE = [['never', 'Never'], ['sometimes', 'Sometimes'], ['weekly', 'Every week']];
export const MOLE = ['yes', 'no', 'unsure'];

// ---------------------------------------------------------------- the maths
const mean = list => list.reduce((s, v) => s + v, 0) / list.length;
// from how many times each answer (1 to 6) was given for the cancers and for the benign spots
function aucFrom(cancer, benign) {
  let wins = 0, below = 0, nc = 0, nb = 0;
  for (let v = 1; v <= 6; v++) { wins += cancer[v] * (below + benign[v] / 2); below += benign[v]; nc += cancer[v]; nb += benign[v]; }
  return nc && nb ? wins / (nc * nb) : null;
}
export function auc(cancer, benign) {
  const count = list => list.reduce((c, v) => { c[v]++; return c; }, [0, 0, 0, 0, 0, 0, 0]);
  return aucFrom(count(cancer), count(benign));
}
// a small seeded random number generator (mulberry32)
export function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const quantile = (sorted, q) => { const i = (sorted.length - 1) * q, lo = Math.floor(i); return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo); };

// `runs`: finished tests on the same photo set. `photos`: the set, each with an id and its truth.
const MEASURES = ['sens', 'spec', 'auc'];
export function analyseTest(runs, photos, { draws = 2000, seed = 2026 } = {}) {
  const cancers = photos.filter(p => p.truth !== 'benign'), benign = photos.filter(p => p.truth === 'benign');
  const list = runs.filter(r => photos.every(p => r.answers[p.id] && r.answers[p.id].final));
  const out = { readers: list.length, cancers: cancers.length, benign: benign.length };
  if (!list.length) return out;

  // the answers as small tables: [clinician][photo], before and after
  const grid = (group, k) => list.map(r => group.map(p => r.answers[p.id][k]));
  const g = { before: { c: grid(cancers, 'first'), b: grid(benign, 'first') }, after: { c: grid(cancers, 'final'), b: grid(benign, 'final') } };
  const score = (when, who, ci, bi) => {
    const cc = [0, 0, 0, 0, 0, 0, 0], bb = [0, 0, 0, 0, 0, 0, 0], c = g[when].c[who], b = g[when].b[who];
    for (const i of ci) cc[c[i]]++;
    for (const i of bi) bb[b[i]]++;
    return { sens: (cc[4] + cc[5] + cc[6]) / ci.length, spec: (bb[1] + bb[2] + bb[3]) / bi.length, auc: aucFrom(cc, bb) };
  };
  const each = [...list.keys()], allC = [...cancers.keys()], allB = [...benign.keys()];
  const average = (who, ci, bi) => {
    const r = { before: { sens: 0, spec: 0, auc: 0 }, after: { sens: 0, spec: 0, auc: 0 } };
    for (const when of ['before', 'after']) for (const w of who) { const s = score(when, w, ci, bi); for (const m of MEASURES) r[when][m] += s[m] / who.length; }
    return r;
  };
  const point = average(each, allC, allB);
  const random = seeded(seed), draw = n => Array.from({ length: n }, () => Math.floor(random() * n));
  const spread = { before: { sens: [], spec: [], auc: [] }, after: { sens: [], spec: [], auc: [] }, change: { sens: [], spec: [], auc: [] } };
  for (let i = 0; i < draws; i++) {
    const s = average(list.length > 1 ? draw(list.length) : each, draw(cancers.length), draw(benign.length));
    for (const m of MEASURES) { spread.before[m].push(s.before[m]); spread.after[m].push(s.after[m]); spread.change[m].push(s.after[m] - s.before[m]); }
  }
  const range = (when, m, p) => { const s = spread[when][m].sort((x, y) => x - y); return { p, lo: quantile(s, 0.025), hi: quantile(s, 0.975) }; };
  out.measures = Object.fromEntries(MEASURES.map(m => [m, { before: range('before', m, point.before[m]), after: range('after', m, point.after[m]), change: range('change', m, point.after[m] - point.before[m]) }]));

  // each clinician on their own
  out.each = each.map(w => ({ id: list[w].id, ...average([w], allC, allB) }));
  // what changed after seeing Nevio
  const ch = { answers: 0, changed: 0, cancerCaught: 0, cancerDropped: 0, benignSpared: 0, benignReferred: 0 };
  for (const r of list) for (const p of photos) {
    const a = r.answers[p.id], was = refers(a.first), is = refers(a.final);
    ch.answers++;
    if (was === is) continue;
    ch.changed++;
    if (p.truth === 'benign') ch[is ? 'benignReferred' : 'benignSpared']++; else ch[is ? 'cancerCaught' : 'cancerDropped']++;
  }
  out.changes = ch;
  // by kind of spot, and Nevio by itself (which depends a little on each clinician's answer about moles)
  const share = (group, k) => mean(list.flatMap(r => group.map(p => (refers(r.answers[p.id][k]) ? 1 : 0))));
  const nevio = group => mean(list.flatMap(r => group.map(p => (r.answers[p.id].nevio === 'routine' ? 0 : 1))));
  out.kinds = [['Melanoma', 'melanoma'], ['Other skin cancer', 'other'], ['Benign', 'benign']].map(([label, t]) => {
    const group = photos.filter(p => p.truth === t);
    return { label, photos: group.length, before: group.length ? share(group, 'first') : null, after: group.length ? share(group, 'final') : null, nevio: group.length ? nevio(group) : null };
  });
  out.nevio = { sens: nevio(cancers), spec: 1 - nevio(benign) };
  const times = list.map(r => photos.reduce((s, p) => s + (r.answers[p.id].seconds || 0), 0)).sort((x, y) => x - y);
  out.minutes = quantile(times, 0.5) / 60;
  return out;
}

// ---------------------------------------------------------------- the file a clinician sends back
// One row for each photo. No name, no contact details, no date but the year.
export const TEST_COLUMNS = [
  'reader', 'kind', 'taken_before', 'year', 'photo_set', 'model', 'role', 'field', 'years_in_practice', 'dermatoscope_use',
  'order', 'photo', 'looks_like_mole', 'first_answer', 'nevio_suggestion', 'final_answer', 'seconds',
];
export const READER_RE = /^R-[A-HJ-NP-Z2-9]{6}$/;
const LEVELS = ['routine', 'review', 'urgent'];
const known = (list, v) => (list.some(([k]) => k === v) ? v : '');

export function testCsv(runs) {
  const rows = runs.flatMap(r => r.order.map((id, i) => [id, i, r.answers[id]]).filter(([, , a]) => a && a.final).map(([id, i, a]) => [
    r.id, r.kind, r.again ? 'yes' : 'no', r.year, r.set, r.model, r.about.role, r.about.field, r.about.years, r.about.scope,
    i + 1, id, a.mole, a.first, a.nevio, a.final, a.seconds ?? '',
  ]));
  return [TEST_COLUMNS, ...rows].map(r => r.join(',')).join('\r\n') + '\r\n'; // every value is a code or a number: nothing to quote
}

// Reads those files back, value by value. Anything that doesn't fit is left out and counted.
export function readTestCsv(text, setId, photoIds) {
  const rows = parseCsv(text), head = (rows[0] || []).map(x => x.trim());
  if (!TEST_COLUMNS.every(c => head.includes(c))) return { runs: [], skipped: 0, error: "This isn't a photo test file." };
  const runs = new Map(), ids = new Set(photoIds);
  let skipped = 0, otherSet = false;
  for (const raw of rows.slice(1)) {
    const r = Object.fromEntries(head.map((k, i) => [k, (raw[i] ?? '').trim()]));
    const first = Number(r.first_answer), final = Number(r.final_answer), order = Number(r.order), scale = v => Number.isInteger(v) && v >= 1 && v <= 6;
    if (r.photo_set !== setId) { otherSet = true; skipped++; continue; }
    if (!READER_RE.test(r.reader) || !['trial', 'study'].includes(r.kind) || !ids.has(r.photo) || !MOLE.includes(r.looks_like_mole) || !LEVELS.includes(r.nevio_suggestion) || !scale(first) || !scale(final) || !(order >= 1 && order <= ids.size)) { skipped++; continue; }
    if (!runs.has(r.reader)) runs.set(r.reader, { id: r.reader, kind: r.kind, again: r.taken_before === 'yes', year: /^\d{4}$/.test(r.year) ? r.year : '', set: setId, model: /^[\w.-]{1,40}$/.test(r.model) ? r.model : '', about: { role: known(ROLES, r.role), field: known(FIELDS, r.field), years: known(YEARS, r.years_in_practice), scope: known(SCOPE_USE, r.dermatoscope_use) }, order: [], answers: {} });
    const run = runs.get(r.reader), seconds = Number(r.seconds);
    if (run.answers[r.photo]) { skipped++; continue; }
    run.order[order - 1] = r.photo;
    run.answers[r.photo] = { mole: r.looks_like_mole, first, nevio: r.nevio_suggestion, final, seconds: r.seconds !== '' && seconds >= 0 && seconds < 36000 ? seconds : 0 };
  }
  for (const run of runs.values()) run.order = run.order.filter(Boolean);
  return { runs: [...runs.values()], skipped, error: !runs.size && otherSet ? 'This file is from a different set of photos.' : '' };
}

// Which tests count: finished, a clinician's first time, and never trial runs mixed with study ones.
export function countable(runs, photoIds) {
  const done = [...new Map(runs.map(r => [r.id, r])).values()].filter(r => photoIds.every(id => r.answers[id] && r.answers[id].final));
  const study = done.filter(r => r.kind === 'study');
  const kind = study.length ? 'study' : 'trial', pool = study.length ? study : done;
  const runsThatCount = pool.filter(r => !r.again);
  return { kind, runs: runsThatCount, unfinished: new Set(runs.map(r => r.id)).size - done.length, repeats: pool.length - runsThatCount.length, trials: study.length ? done.length - study.length : 0 };
}
