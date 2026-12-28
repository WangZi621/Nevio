// Tests for the pilot's study maths and its export format. Run from the repo root: node --test app/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wilson, binary, weightedKappa, appropriate, truthOf, analyse, describe } from '../stats.js';
import { toCsv, fromCsv, parseCsv, toRow, mergeCases, caseId, chartNote, dayText, fhirBundle, fromBackup, COLUMNS } from '../records.js';

const close = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} is not close to ${b}`);

test('Wilson intervals match published values', () => {
  const a = wilson(9, 10);
  close(a.p, 0.9); close(a.lo, 0.5958, 1e-3); close(a.hi, 0.9821, 1e-3);
  const b = wilson(0, 10);
  assert.equal(b.lo, 0); close(b.hi, 0.2775, 1e-3);
  const c = wilson(180, 200); // the evidence grid's 90.0%
  close(c.lo, 0.8506, 1e-3); close(c.hi, 0.9343, 1e-3);
  assert.equal(wilson(0, 0).p, null);
});

test('weighted kappa: perfect, reversed and a hand-worked case', () => {
  const same = ['routine', 'review', 'urgent'].flatMap(l => Array(5).fill([l, l]));
  assert.equal(weightedKappa(same).kappa, 1);
  const reversed = [...Array(5).fill(['routine', 'urgent']), ...Array(5).fill(['urgent', 'routine'])];
  close(weightedKappa(reversed).kappa, -1);
  // po = 0.875, pe = 0.5625, kappa = 0.3125 / 0.4375
  const k = weightedKappa([['routine', 'routine'], ['routine', 'review'], ['review', 'review'], ['urgent', 'urgent']]);
  close(k.kappa, 0.3125 / 0.4375);
  assert.equal(k.n, 4);
  close(k.agree, 0.75);
  assert.equal(weightedKappa([['routine', '']]).kappa, null);
});

test('reference standard and appropriate triage', () => {
  assert.deepEqual(truthOf({ biopsy: 'bcc', derm_diagnosis: 'benign' }), { cls: 'other', by: 'biopsy' }, 'biopsy wins');
  assert.deepEqual(truthOf({ biopsy: 'not_done', derm_diagnosis: 'benign' }), { cls: 'benign', by: 'dermatologist' });
  assert.equal(truthOf({ biopsy: 'pending', derm_diagnosis: 'unsure' }), null);
  assert.equal(appropriate('urgent', 'melanoma'), true);
  assert.equal(appropriate('review', 'melanoma'), false);
  assert.equal(appropriate('review', 'other'), true);
  assert.equal(appropriate('urgent', 'benign'), false);
  const b = binary([{ c: 1, a: 1 }, { c: 0, a: 1 }, { c: 0, a: 0 }, { c: 1, a: 0 }, { c: null, a: 1 }], x => (x.c === null ? null : !!x.c), x => !!x.a);
  assert.deepEqual([b.tp, b.fn, b.tn, b.fp], [1, 1, 1, 1]);
});

function mk(over) {
  return { case_id: 'S01-AB-0001', site: 'S01', device: 'AB', nevio_suggestion: 'routine', clinician_first: 'routine', clinician_final: 'routine', ...over };
}

test('analyse: a small pilot, counted by hand', () => {
  const cases = [
    // two melanomas: Nevio flags both; the clinician missed one at first and changed after seeing Nevio
    mk({ case_id: 'S01-AB-0001', biopsy: 'melanoma', nevio_suggestion: 'urgent', clinician_first: 'review', clinician_final: 'urgent', derm_urgency: 'urgent', skin_type: 2 }),
    mk({ case_id: 'S01-AB-0002', biopsy: 'melanoma', nevio_suggestion: 'urgent', clinician_first: 'urgent', clinician_final: 'urgent', derm_urgency: 'urgent', skin_type: 5 }),
    // a basal cell carcinoma Nevio sends for review
    mk({ case_id: 'S01-AB-0003', biopsy: 'bcc', nevio_suggestion: 'review', clinician_first: 'routine', clinician_final: 'review', derm_urgency: 'review', skin_type: 3 }),
    // two benign spots by the dermatologist: Nevio refers one (a false alarm), the clinician changes for the worse once
    mk({ case_id: 'S01-AB-0004', biopsy: 'not_done', derm_diagnosis: 'benign', nevio_suggestion: 'urgent', clinician_first: 'routine', clinician_final: 'urgent', derm_urgency: 'routine' }),
    mk({ case_id: 'S01-AB-0005', biopsy: 'benign', nevio_suggestion: 'routine', clinician_first: 'routine', clinician_final: 'routine', derm_urgency: 'routine', skin_type: 1 }),
    // still waiting for an outcome
    mk({ case_id: 'S01-AB-0006', biopsy: 'pending', nevio_suggestion: 'review', clinician_first: 'review', clinician_final: 'review' }),
  ];
  const a = analyse(cases);
  assert.equal(a.total, 6);
  assert.equal(a.known, 5);
  assert.equal(a.byBiopsy, 4);
  assert.equal(a.byDerm, 1);
  assert.equal(a.awaiting, 1);
  assert.deepEqual(a.classes, { melanoma: 2, other: 1, benign: 2 });

  // Nevio: melanoma 2 of 2 flagged; 1 of 3 non-melanomas flagged urgent -> specificity 2 of 3
  assert.deepEqual([a.deciders.nevio.melanoma.sens.k, a.deciders.nevio.melanoma.sens.n], [2, 2]);
  assert.deepEqual([a.deciders.nevio.melanoma.spec.k, a.deciders.nevio.melanoma.spec.n], [2, 3]);
  // any cancer: 3 of 3 referred; benign 1 of 2 left alone
  assert.deepEqual([a.deciders.nevio.cancer.sens.k, a.deciders.nevio.cancer.spec.k, a.deciders.nevio.cancer.spec.n], [3, 1, 2]);
  // clinician first: melanoma 1 of 2 urgent; final: 2 of 2
  assert.equal(a.deciders.first.melanoma.sens.k, 1);
  assert.equal(a.deciders.final.melanoma.sens.k, 2);
  // three changes: two better (melanoma, bcc), one worse (benign sent urgently); all three toward Nevio
  assert.deepEqual(a.changes, { withBoth: 6, changed: 3, better: 2, worse: 1, unknown: 0, towardNevio: 3 });
  // Nevio agrees with the dermatologist's urgency on 4 of 5
  close(a.agreement.nevio.agree, 0.8);
  assert.equal(a.agreement.nevio.n, 5);
  // skin types: I and II has 2 known cases (types 1 and 2), V and VI has 1, not given has 1 known (the derm-benign one)
  const g = Object.fromEntries(a.bySkin.map(x => [x.label, x.n]));
  assert.deepEqual(g, { 'I and II': 2, 'III and IV': 1, 'V and VI': 1, 'Not given': 1 });
  assert.equal(describe(a.deciders.nevio.melanoma.sens), '2 of 2 (too few to estimate)');
  assert.match(describe(wilson(18, 20)), /^90\.0% \(95% CI 69\.9 to 97\.2\), 18 of 20$/);
});

test('export: de-identified, round-trips, and refuses junk', () => {
  const c = {
    case_id: caseId('S01', 'AB', 7), site: 'S01', device: 'AB', clinician: 'DL', created: '2027-03-04T15:22:00.000Z', model: 'nevio-research-v3',
    age: 93, sex: 'female', body_site: 'head/neck', looks_like_mole: 'yes', diameter_mm: 6.25, skin_type: 2,
    photo_quality_ok: true, photo_quality_override: false, sharpness: 120.44, brightness: 150.2, contrast: 30.1,
    nevio_melanoma: 0.82133, nevio_other: 0.0172, nevio_benign: 0.1615, nevio_suggestion: 'urgent',
    photo_only_melanoma: 0.06, photo_only_other: 0.75, photo_only_benign: 0.18, photo_only_suggestion: 'review',
    clinician_first: 'review', clinician_final: 'urgent', derm_seen: 'yes', derm_urgency: 'urgent', derm_diagnosis: 'melanoma', biopsy: 'melanoma',
    notesThatMustNotLeak: 'Jane Doe',
  };
  assert.equal(c.case_id, 'S01-AB-0007');
  const csv = toCsv([c]);
  const [head, row] = parseCsv(csv);
  assert.deepEqual(head, COLUMNS);
  const r = Object.fromEntries(head.map((h, i) => [h, row[i]]));
  assert.equal(r.year, '2027', 'only the year leaves the device');
  assert.ok(!csv.includes('2027-03-04') && !csv.includes('15:22'), 'no full date or time');
  assert.equal(r.age, '90+', 'ages of 90 or more are grouped');
  assert.equal(r.nevio_melanoma, '0.8213');
  assert.ok(!csv.includes('Jane'), 'fields outside the export never leave');

  const back = fromCsv(csv);
  assert.equal(back.error, '');
  assert.equal(back.cases.length, 1);
  const b = back.cases[0];
  assert.equal(b.age, 90);
  assert.equal(b.year, '2027');
  assert.equal(b.nevio_suggestion, 'urgent');
  assert.equal(b.photo_quality_ok, true);
  close(b.diameter_mm, 6.3, 1e-9);
  assert.deepEqual(toRow(b), toRow({ ...c, age: 90, diameter_mm: 6.3 }), 'a second export of the import is the same file');

  // junk rows are skipped and counted; wrong files are refused
  const bad = csv + 'S01-AB-0008,S01,AB,,2027,,,,,,,,,,,,,,,,,maybe,,,,,urgent,urgent,,,,\r\n' + 'Robert,S01\r\n';
  assert.deepEqual([fromCsv(bad).cases.length, fromCsv(bad).skipped], [1, 2]);
  assert.match(fromCsv('name,email\nA,b').error, /isn't a Nevio pilot export/);
  assert.match(fromCsv('').error, /empty/);

  // a formula-looking value is neutralised on the way out and restored on the way in
  const f = toCsv([{ ...c, clinician: '=X' }]);
  assert.ok(f.includes(",'=X,"));
  assert.equal(fromCsv(f).cases[0].clinician, '=X');

  // quoted fields with commas, quotes and line breaks
  assert.deepEqual(parseCsv('a,b\r\n"x, ""y""","line\nbreak"\r\n'), [['a', 'b'], ['x, "y"', 'line\nbreak']]);
});

test('merging exports: newest wins, sorted by case ID', () => {
  const a = [mk({ case_id: 'S01-AB-0002', biopsy: 'pending' }), mk({ case_id: 'S01-AB-0001' })];
  const b = [mk({ case_id: 'S01-AB-0002', biopsy: 'melanoma' }), mk({ case_id: 'S02-CD-0001' })];
  const m = mergeCases(a, b);
  assert.deepEqual(m.map(x => x.case_id), ['S01-AB-0001', 'S01-AB-0002', 'S02-CD-0001']);
  assert.equal(m[1].biopsy, 'melanoma');
});

test('chart note and FHIR file: the result, marked as a test, with no patient identity', () => {
  const c = { case_id: 'S01-KV-0007', site: 'S01', created: '2026-12-22T21:00:00.000Z', updated: '2026-12-22T21:05:00.000Z', age: 65, sex: 'female', body_site: 'head/neck',
    nevio_melanoma: 0.8167, nevio_other: 0.018, nevio_benign: 0.1653, nevio_suggestion: 'urgent', clinician_final: 'review' };
  const note = chartNote(c);
  assert.match(note, /^NEVIO SKIN LESION SCORE: TEST ONLY, NOT FOR PATIENT CARE\n/);
  assert.match(note, /Nevio suggested: Refer urgently\nScores: melanoma 82%, other skin cancer 2%, benign 17%/);
  assert.match(note, /Clinician's decision: Refer for review/);
  let n = 0;
  const b = fhirBundle(c, () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`);
  const res = b.entry.map(e => e.resource);
  assert.deepEqual(res.map(r => r.resourceType), ['DiagnosticReport', 'Observation', 'Observation', 'Observation', 'DocumentReference']);
  assert.ok(res.every(r => r.meta.security[0].code === 'HTEST'), 'every resource is marked as test data');
  assert.ok(res.every(r => !('subject' in r)), 'no patient reference: the app never has one');
  assert.deepEqual(res[0].result.map(x => x.reference), b.entry.slice(1, 4).map(e => e.fullUrl));
  assert.deepEqual(res.slice(1, 4).map(o => o.valueQuantity.value), [82, 2, 17]);
  assert.equal(Buffer.from(res[4].content[0].attachment.data, 'base64').toString('utf8'), note);
});

test('a backup keeps only what the app writes, in the shape it writes it', () => {
  const good = { case_id: 'S01-KV-0007', site: 'S01', device: 'KV', clinician: 'DL', created: '2026-12-22T21:00:00.000Z', age: 65, sex: 'female', body_site: 'head/neck',
    nevio_suggestion: 'urgent', nevio_melanoma: 0.8, clinician_first: 'review', clinician_final: 'urgent', photo_quality_ok: true, model: 'nevio-research-v3', app: '2026-12-22c' };
  assert.deepEqual(fromBackup(good), { ...good, updated: '', year: '', looks_like_mole: '', photo_source: '', photo_only_suggestion: '', derm_seen: '', derm_urgency: '', derm_diagnosis: '', biopsy: '', photo_quality_override: false,
    next_step: '', recheck: '', family_history: '', sun_exposure: '', cream: '' });
  const bad = fromBackup({ ...good, clinician: 'Jane Doe 215-555-0100', sex: 'Jane', age: '65', created: 'yesterday', model: 'John Smith', photo: 'data:image/png;base64,AAAA', clinician_final: { toString: 1 }, nevio_melanoma: 7 });
  assert.equal(bad.clinician, ''); assert.equal(bad.sex, ''); assert.equal(bad.created, ''); assert.equal(bad.model, ''); assert.equal(bad.clinician_final, '');
  assert.ok(!('age' in bad) && !('photo' in bad) && !('nevio_melanoma' in bad));
  assert.equal(fromBackup({ ...good, nevio_suggestion: 'constructor' }), null);
  assert.equal(fromBackup({ ...good, case_id: 'S01-KV-9' }), null);
  assert.equal(fromBackup(null), null);
});

test('no kappa when every decision was the same', () => {
  assert.equal(weightedKappa(Array(12).fill(['review', 'review'])).kappa, null);
});

test('photos taken without a dermatoscope are kept apart, and say so in the chart note', () => {
  const cases = [mk({ case_id: 'S01-AB-0001', photo_source: 'dermatoscope', biopsy: 'melanoma', nevio_suggestion: 'urgent' }), mk({ case_id: 'S01-AB-0002', photo_source: 'camera', biopsy: 'melanoma', nevio_suggestion: 'routine' }), mk({ case_id: 'S01-AB-0003' })];
  const [scope, camera] = analyse(cases).byPhoto;
  assert.deepEqual([scope.cases, scope.n, scope.melanoma.sens.k], [1, 1, 1]);
  assert.deepEqual([camera.cases, camera.n, camera.melanoma.sens.k], [1, 1, 0]);
  assert.deepEqual(fromCsv(toCsv(cases)).cases.map(c => c.photo_source), ['dermatoscope', 'camera', '']);
  assert.match(chartNote(cases[1]), /Photo: without a dermatoscope\. Nevio is built for dermatoscope photos/);
  assert.doesNotMatch(chartNote(cases[2]), /Photo:/);
  // an export made before the question existed still loads
  const old = toCsv([cases[0]]).split('\r\n').map(l => l.split(',').filter((_, i) => i !== COLUMNS.indexOf('photo_source')).join(',')).join('\r\n');
  assert.equal(fromCsv(old).cases[0].photo_source, '');
});

test('next step, recheck date, and notes: kept, copied to the chart, and exported without the date', () => {
  const c = mk({ nevio_melanoma: 0.04, nevio_other: 0.1, nevio_benign: 0.86, skin_type: 5, next_step: 'watch', recheck: '2027-03-28', family_history: 'yes', cream: 'no' });
  const note = chartNote(c);
  assert.match(note, /Next step: Watch it, recheck by March 28, 2027/);
  assert.match(note, /notes, not used in the score: Family history of melanoma: yes; Cream on the spot: no/);
  assert.match(note, /does not rule out cancer/, 'a routine result never reads as an all-clear');
  assert.match(note, /very little data on darker skin/);
  assert.match(fhirBundle(c, () => 'id').entry[0].resource.conclusion, /Routine follow-up\. This result does not rule out cancer/);
  assert.doesNotMatch(chartNote({ ...c, nevio_suggestion: 'urgent', skin_type: 2 }), /rule out|darker skin/);

  assert.match(chartNote({ ...c, app: '2026-12-28a' }), /not used in the score: Skin type: V; Family history/, 'since that version the type is a note');

  const csv = toCsv([c]);
  assert.equal(parseCsv(csv)[1][COLUMNS.indexOf('skin_type')], '5', 'and it is still exported');
  assert.ok(!csv.includes('2027-03-28') && !csv.includes('recheck'), 'the recheck date stays on the device');
  const back = fromCsv(csv).cases[0];
  assert.deepEqual([back.next_step, back.family_history, back.sun_exposure, back.cream], ['watch', 'yes', '', 'no']);
  assert.equal(fromCsv(csv.replace(',watch,', ',cut it off,')).cases.length, 0, 'an unknown next step is refused');

  assert.equal(fromBackup(c).recheck, '2027-03-28');
  assert.equal(fromBackup({ ...c, recheck: 'Jane, March' }).recheck, '');
  assert.equal(fromBackup({ ...c, next_step: 'biopsy' }).recheck, '', 'a recheck date belongs to watching');
  assert.equal(fromBackup({ ...c, family_history: 'mother, Jane Doe' }).family_history, '');
  assert.equal(dayText('2027-13-45'), '');

  // a file from before these questions still loads
  const old = toCsv([c]).split('\r\n').slice(0, 2).map(l => parseCsv(l)[0]), keep = COLUMNS.map((k, i) => (['next_step', 'family_history', 'sun_exposure', 'cream'].includes(k) ? -1 : i)).filter(i => i >= 0);
  assert.equal(fromCsv(old.map(r => keep.map(i => r[i]).join(',')).join('\r\n')).cases[0].next_step, '');
});
