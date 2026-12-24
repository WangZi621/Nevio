// Tests for the photo test's maths and its file format. Run from the repo root: node --test app/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyseTest, auc, countable, readTestCsv, seeded, testCsv, TEST_COLUMNS } from '../photo-stats.js';

const photos = [...Array(10)].map((_, i) => ({ id: `P${i}`, truth: i < 3 ? 'melanoma' : i < 5 ? 'other' : 'benign' }));
const ids = photos.map(p => p.id);
const run = (id, first, final, more = {}) => ({
  id, kind: 'trial', again: false, year: '2026', set: 'A', model: 'm', about: { role: 'physician', field: 'family', years: '5-14', scope: 'never' },
  order: ids.slice(), answers: Object.fromEntries(ids.map((p, i) => [p, { mole: 'yes', first: first[i], nevio: i < 5 ? 'urgent' : 'routine', final: final[i], seconds: 10 }])), ...more,
});
const perfect = [6, 6, 6, 6, 6, 1, 1, 1, 1, 1], close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('AUC: perfect, reversed, all tied, and a hand-worked case', () => {
  assert.equal(auc([6, 5], [1, 2]), 1);
  assert.equal(auc([1], [6]), 0);
  assert.equal(auc([3, 3], [3, 3]), 0.5);
  // pairs: 4>2, 4=4, 2=2, 2<4 -> 1 + 0.5 + 0.5 + 0 of 4
  assert.equal(auc([4, 2], [2, 4]), 0.5);
  assert.equal(auc([5, 4, 1], [4, 2]), (1 + 1 + 0.5 + 1 + 0 + 0) / 6);
  assert.equal(auc([], [1]), null);
});

test('one clinician: the shares and what changed', () => {
  //            cancers (5)      benign (5)
  const first = [6, 4, 3, 1, 5, 1, 2, 4, 6, 3];
  const final = [6, 5, 4, 1, 3, 1, 2, 3, 6, 4];
  const a = analyseTest([run('R-AAAAAA', first, final)], photos, { draws: 200 });
  close(a.measures.sens.before.p, 3 / 5); close(a.measures.sens.after.p, 3 / 5);
  close(a.measures.spec.before.p, 3 / 5); close(a.measures.spec.after.p, 3 / 5);
  assert.deepEqual(a.changes, { answers: 10, changed: 4, cancerCaught: 1, cancerDropped: 1, benignSpared: 1, benignReferred: 1 });
  assert.equal(a.nevio.sens, 1); assert.equal(a.nevio.spec, 1);
  close(a.minutes, 100 / 60);
});

test('a real improvement shows, no change does not, and the same answers give the same range', () => {
  const guess = seeded(7), rough = () => perfect.map(v => (guess() < 0.35 ? 7 - v : v));
  const helped = [...Array(12)].map((_, i) => run(`R-HHHH${'ABCDEFGHJKLM'[i]}2`, rough(), perfect));
  const a = analyseTest(helped, photos), b = analyseTest(helped, photos);
  assert.ok(a.measures.auc.change.lo > 0, JSON.stringify(a.measures.auc.change));
  assert.deepEqual(a.measures, b.measures);
  assert.equal(a.measures.sens.after.p, 1);
  const same = helped.map(r => ({ ...r, answers: Object.fromEntries(ids.map(p => [p, { ...r.answers[p], final: r.answers[p].first }])) }));
  const s = analyseTest(same, photos);
  assert.equal(s.measures.auc.change.lo, 0); assert.equal(s.measures.auc.change.hi, 0); assert.equal(s.changes.changed, 0);
});

test('the range holds the true value about as often as it should', () => {
  // clinicians who truly refer 80% of cancers and 40% of benign spots, 8 at a time
  const r = seeded(99); let inside = 0; const rounds = 60;
  const many = [...Array(60)].map((_, i) => ({ id: `Q${i}`, truth: i < 30 ? 'melanoma' : 'benign' }));
  for (let k = 0; k < rounds; k++) {
    const runs = [...Array(8)].map((_, w) => ({ id: `R${w}`, answers: Object.fromEntries(many.map(p => [p.id, { first: r() < (p.truth === 'benign' ? 0.4 : 0.8) ? 6 : 1, final: 6, nevio: 'urgent' }])) }));
    const m = analyseTest(runs, many, { draws: 300, seed: k }).measures.sens.before;
    if (m.lo <= 0.8 && m.hi >= 0.8) inside++;
  }
  assert.ok(inside >= 52, `${inside} of ${rounds}`);
});

test('the file goes out and comes back the same, and holds nothing else', () => {
  const r = run('R-ABC234', perfect, perfect.map(v => (v === 6 ? 5 : 2)), { created: '2026-12-24T10:00:00.000Z', name: 'Jane Doe' });
  const csv = testCsv([r]), back = readTestCsv(csv, 'A', ids);
  assert.equal(csv.split('\r\n')[0], TEST_COLUMNS.join(','));
  assert.ok(!/Jane|2026-12/.test(csv), 'no name and no full date');
  assert.equal(back.skipped, 0); assert.equal(back.error, '');
  assert.deepEqual(back.runs[0].answers, r.answers); assert.deepEqual(back.runs[0].about, r.about); assert.deepEqual(back.runs[0].order, r.order);
});

test('broken, edited, and foreign files are refused or cleaned', () => {
  assert.match(readTestCsv('a,b\r\n1,2', 'A', ids).error, /isn't a photo test/);
  assert.match(readTestCsv('', 'A', ids).error, /isn't a photo test/);
  const csv = testCsv([run('R-ABC234', perfect, perfect)]);
  assert.match(readTestCsv(csv, 'B', ids).error, /different set/);
  const lines = csv.trim().split('\r\n');
  const edited = [lines[0], lines[1], lines[1], lines[2].replace('R-ABC234', '<img src=x>'), lines[3].replace(/,6,urgent,/, ',9,urgent,'), lines[4].replace('physician', 'Dr Jane'), lines[5]].join('\n');
  const r = readTestCsv(edited, 'A', ids);
  assert.equal(r.skipped, 3); // the same photo twice, a bad code, an answer off the scale
  assert.equal(r.runs.length, 1); assert.ok(!JSON.stringify(r.runs).includes('Jane') && !JSON.stringify(r.runs).includes('<img'));
});

test('who counts: finished, first time, and never trial runs with study ones', () => {
  const half = run('R-HALF22', perfect, perfect); delete half.answers.P9;
  const again = run('R-AGAAAA', perfect, perfect, { again: true }), t = run('R-TRAAAA', perfect, perfect), s = run('R-STAAAA', perfect, perfect, { kind: 'study' });
  let c = countable([half, again, t, t], ids);
  assert.deepEqual([c.kind, c.runs.map(r => r.id), c.unfinished, c.repeats], ['trial', ['R-TRAAAA'], 1, 1]);
  c = countable([half, again, t, s], ids);
  assert.deepEqual([c.kind, c.runs.map(r => r.id), c.trials], ['study', ['R-STAAAA'], 2]);
  assert.equal(analyseTest([half], photos).readers, 0);
});
