// The photo test: clinicians judge the same photos before and after Nevio's answer, to learn whether Nevio
// helps them choose. No patients, and nothing is sent: the clinician saves a file of answers and emails it.
//
//   #/photo-test           about you, two practice photos, then every photo in an order of its own
//   #/photo-test/results   this device's tests plus the files clinicians sent back
//
// photo-set.js holds the photos, their biopsies, and Nevio's scores, worked out ahead of time by the app's own
// model for each answer to "does it look like a mole", so every clinician sees the same answers at once on any
// device. tools/photo-test says how the photos were picked. photo-stats.js does the maths.
import { APP_VERSION, PHOTO_TEST } from './config.js';
import { $, $$, h, ask, download, pct, plural } from './ui.js';
import { LEVEL_LABEL, SITES } from './records.js';
import { FIELDS, MIN_READERS, MOLE, ROLES, SCOPE_USE, YEARS, analyseTest, countable, readTestCsv, refers, testCsv } from './photo-stats.js';
import { PRACTICE_PHOTOS, SET } from './photo-set.js';
import * as store from './store.js';

const PHOTOS = new Map(SET.photos.map(p => [p.id, p]));
const IDS = [...PHOTOS.keys()];
const SURE = ['sure', 'fairly sure', 'leaning'];
const ANSWERS = { 1: `Don't refer, ${SURE[0]}`, 2: `Don't refer, ${SURE[1]}`, 3: `Don't refer, ${SURE[2]}`, 4: `Refer, ${SURE[2]}`, 5: `Refer, ${SURE[1]}`, 6: `Refer, ${SURE[0]}` };
const SPOTS = { melanoma: 'melanoma', other: 'skin cancer', benign: 'harmless' };

let run = null;       // the test being taken; it is saved after every answer
let warmUp = -1;      // which practice photo is showing, or -1
let seen = null;      // the practice answer in progress: practice is never saved
let shownAt = 0, spent = 0; // time with this photo on screen, not counting time away from the app
let files = [];       // clinicians' files loaded into the results
let busy = false;

// ---------------------------------------------------------------- the pieces of the page
const only = id => {
  for (const x of ['pt-start', 'pt-q', 'pt-done', 'pt-results']) $(`#${x}`).hidden = x !== id;
  // while answering, the photo and the answers get the whole screen
  $('#h-pt').className = id === 'pt-q' ? 'sr' : '';
  $('#pt-trial').hidden = PHOTO_TEST.open || id === 'pt-q';
};
const options = (list, first = 'Choose') => [h('option', { value: '', text: first }), ...list.map(([v, t]) => h('option', { value: v, text: t }))];
const picked = name => { const x = $(`#pt-q input[name="${name}"]:checked`); return x ? x.value : ''; };
const fail = (sel, msg) => { const e = $(sel); e.textContent = msg; e.hidden = !msg; };

function scale(name) {
  const cell = v => h('label', { class: 'scale-cell' }, h('input', { type: 'radio', name, value: String(v), 'aria-label': ANSWERS[v] }), h('span', { text: SURE[v < 4 ? v - 1 : 6 - v].replace(/^./, c => c.toUpperCase()) }));
  return [
    h('div', { class: 'scale-half' }, h('b', { text: "Don't refer" }), h('div', {}, [1, 2, 3].map(cell))),
    h('div', { class: 'scale-half refer' }, h('b', { text: 'Refer' }), h('div', {}, [4, 5, 6].map(cell))),
  ];
}

export function wirePhotoTest() {
  $('#h-photo-test').hidden = !PHOTO_TEST.open;
  if (PHOTO_TEST.open) {
    $('#help-pt').textContent = "Judge photos before and after you see Nevio's answer. It shows whether Nevio helps clinicians choose.";
    $('#pt-agree').hidden = false;
    $('#pt-agree').replaceChildren(h('b', { text: "It's your choice." }), ` An ethics board approved this test (${PHOTO_TEST.approval}). You can stop at any time and send nothing. Starting means you agree to take part.`);
  }
  $('#pt-n').textContent = String(IDS.length);
  $('#pt-role').replaceChildren(...options(ROLES));
  $('#pt-field').replaceChildren(...options(FIELDS));
  $('#pt-years').replaceChildren(...options(YEARS));
  $('#pt-scope').replaceChildren(...options(SCOPE_USE));
  $('#pt-mole').replaceChildren(...MOLE.map(v => h('label', { class: 'scale-cell' }, h('input', { type: 'radio', name: 'pt-mole', value: v }), h('span', { text: v.replace(/^./, c => c.toUpperCase()) }))));
  $('#pt-scale-first').replaceChildren(...scale('pt-first'));
  $('#pt-scale-final').replaceChildren(...scale('pt-final'));

  $('#pt-about').addEventListener('submit', e => { e.preventDefault(); begin(); });
  $('#pt-continue').addEventListener('click', async () => { if (await photosReady()) showPhoto(); });
  $('#pt-discard').addEventListener('click', async () => {
    if (!run || !(await ask('Discard this unfinished test? Its answers are deleted from this device.'))) return;
    await store.deleteTest(run.id); run = null; await renderPhotoTest('');
  });
  $('#pt-stop').addEventListener('click', () => { location.hash = '#/home'; });
  $('#pt-q').addEventListener('submit', e => { e.preventDefault(); if ($('#pt-second').hidden) lockFirst(); else finish(Number(picked('pt-final'))); });
  $('#pt-keep').addEventListener('click', () => finish(current().first));
  $('#pt-save').addEventListener('click', () => {
    download(`nevio-photo-test-${run.id}.csv`, 'text/csv', testCsv([run]));
    $('#pt-saved').textContent = 'Saved to your downloads. Email it to hello@nevio.systems.';
  });
  $('#pt-files').addEventListener('change', loadFiles);
  $('#pt-clear').addEventListener('click', () => { files = []; fail('#pt-files-error', ''); renderResults(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (shownAt === -1) shownAt = performance.now(); });

  const zoom = $('#pt-zoom'), img = $('#pt-img');
  zoom.addEventListener('pointermove', e => {
    const r = zoom.getBoundingClientRect();
    img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
    zoom.classList.add('on');
  });
  zoom.addEventListener('pointerleave', () => zoom.classList.remove('on'));
  zoom.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') zoom.classList.remove('on'); });
}

export async function renderPhotoTest(where) {
  pause(); shownAt = 0;
  warmUp = -1;
  if (where === 'results') { only('pt-results'); return renderResults(); }
  const open = (await store.allTests()).filter(r => !r.done && r.set === SET.id);
  run = open.length ? open[open.length - 1] : null;
  only('pt-start');
  fail('#pt-error', '');
  $('#pt-loading').textContent = '';
  $('#pt-resume').hidden = !run;
  $('#pt-about').hidden = !!run;
  if (run) $('#pt-resume-line').textContent = `You've finished ${answered()} of ${IDS.length} photos.`;
}

// ---------------------------------------------------------------- starting
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 of them, so each random byte is an even pick
const code = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => LETTERS[b % 32]).join('');
function shuffled(list) {
  const out = list.slice(), r = crypto.getRandomValues(new Uint32Array(out.length));
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor((r[i] / 4294967296) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

async function begin() {
  const about = { role: $('#pt-role').value, field: $('#pt-field').value, years: $('#pt-years').value, scope: $('#pt-scope').value }, again = $('#pt-again').value;
  const missing = $$('#pt-about select').find(s => !s.value);
  if (missing) { fail('#pt-error', 'Answer all five to start.'); missing.focus(); return; }
  fail('#pt-error', '');
  if (busy || !(await photosReady())) return;
  const now = new Date();
  run = {
    id: `R-${code(6)}`, kind: PHOTO_TEST.open ? 'study' : 'trial', again: again === 'yes', set: SET.id, model: SET.model, app: APP_VERSION,
    created: now.toISOString(), year: String(now.getFullYear()), about, order: shuffled(IDS), answers: {}, done: '',
  };
  $('#pt-about').reset();
  warmUp = 0; seen = {};
  showPhoto();
}

// Every photo is fetched before the first question, so nothing loads (or fails) in the middle.
async function photosReady() {
  if (busy) return false;
  busy = true;
  const list = [...PRACTICE_PHOTOS, ...SET.photos], line = $('#pt-loading');
  let got = 0;
  $('#pt-begin').disabled = true;
  try {
    await Promise.all(list.map(async p => {
      const res = await fetch(p.file);
      if (!res.ok) throw new Error('missing');
      await res.blob();
      line.textContent = `Getting the photos ready: ${++got} of ${list.length}`;
    }));
    line.textContent = '';
    return true;
  } catch {
    line.textContent = '';
    fail('#pt-error', "Some photos didn't download. Check the internet connection, then try again.");
    $('#pt-about').hidden = false;
    return false;
  } finally { busy = false; $('#pt-begin').disabled = false; }
}

// ---------------------------------------------------------------- one photo at a time
const answered = () => IDS.filter(id => run.answers[id] && run.answers[id].final).length;
const nextId = () => run.order.find(id => !(run.answers[id] && run.answers[id].final));
const photo = () => (warmUp >= 0 ? PRACTICE_PHOTOS[warmUp] : PHOTOS.get(nextId()));
const current = () => (warmUp >= 0 ? seen : (run.answers[nextId()] ||= {}));

function showPhoto() {
  const p = photo();
  if (!p) return showDone();
  only('pt-q');
  const n = answered(), a = current();
  $('#pt-count').textContent = warmUp >= 0 ? `Practice ${warmUp + 1} of ${PRACTICE_PHOTOS.length}` : `Photo ${n + 1} of ${IDS.length}`;
  $('#pt-kind').hidden = run.kind === 'study';
  $('#pt-bar').max = IDS.length; $('#pt-bar').value = n;
  $('#pt-stop').hidden = warmUp >= 0;
  $('#pt-img').src = p.file;
  $('#pt-zoom').classList.remove('on');
  const site = (SITES.find(([v]) => v === p.site) || [])[1];
  $('#pt-facts').textContent = [p.age >= 90 ? 'Age 90 or over' : p.age ? `Age ${p.age}` : 'Age not recorded', p.sex || 'sex not recorded', site ? site.toLowerCase() : 'body site not recorded'].join(', ');
  for (const x of $$('#pt-q input')) { x.checked = false; x.disabled = false; }
  fail('#pt-e1', ''); fail('#pt-e2', '');
  $('#pt-truth').hidden = true; $('#pt-keep').hidden = false; $('#pt-next').textContent = 'Next photo';
  $('#pt-first').hidden = false; $('#pt-second').hidden = true;
  spent = 0; shownAt = performance.now();
  if (a.first) showNevio(p, a); // stopped after seeing Nevio: carry on from there, with the first answer locked
  window.scrollTo(0, 0);
  $('#pt-count').focus({ preventScroll: true });
}

function pause() { if (shownAt > 0) { spent += performance.now() - shownAt; shownAt = -1; } }

async function lockFirst() {
  const mole = picked('pt-mole'), first = Number(picked('pt-first'));
  if (!mole || !first) return fail('#pt-e1', mole ? "Choose what you'd do." : 'Say whether it looks like a mole. Unsure is fine.');
  fail('#pt-e1', '');
  if (busy) return;
  busy = true;
  const p = photo(), a = current();
  Object.assign(a, { mole, first, nevio: p[mole].level, seconds: seconds() });
  const saved = await keep();
  busy = false;
  if (!saved) { delete a.first; return; }
  spent = 0; shownAt = performance.now();
  showNevio(p, a);
}

const seconds = () => { pause(); shownAt = 0; return Math.round(spent / 1000); };
async function keep() {
  if (warmUp >= 0) return true;
  try { await store.putTest(run); return true; } catch { fail($('#pt-second').hidden ? '#pt-e1' : '#pt-e2', "This device couldn't save your answer. Free up some space, then try again."); return false; }
}

function showNevio(p, a) {
  const s = p[a.mole];
  $('#pt-first').hidden = true; $('#pt-second').hidden = false;
  const word = $('#pt-word');
  word.textContent = LEVEL_LABEL[s.level]; word.className = `suggestion ${s.level}`;
  for (const row of $$('#pt-bars .bar-row')) {
    const v = s.scores[Number(row.dataset.k)];
    $('.v', row).textContent = pct(v);
    $('.fill', row).style.width = `${v * 100}%`;
  }
  $('#pt-note').textContent = s.note || '';
  $('#pt-note').hidden = !s.note;
  $('#pt-was').textContent = `You said: ${ANSWERS[a.first].replace(/^D/, 'd').replace(/^R/, 'r')}.`;
  $('#pt-says').focus({ preventScroll: true });
  if (matchMedia('(max-width: 900px)').matches) $('#pt-second').scrollIntoView({ block: 'start' });
}

async function finish(final) {
  const p = photo(), a = current();
  if (!$('#pt-truth').hidden) return onward(); // practice, after its answer was shown
  if (!final) return fail('#pt-e2', "Choose what you'd do now, or keep your answer.");
  if (busy || a.final) return;
  fail('#pt-e2', '');
  busy = true;
  const before = a.seconds;
  Object.assign(a, { final, seconds: before + seconds() });
  const last = warmUp < 0 && !nextId();
  if (last) run.done = new Date().toISOString();
  const saved = await keep();
  busy = false;
  if (!saved) { delete a.final; a.seconds = before; run.done = ''; shownAt = performance.now(); return; }
  if (warmUp < 0) return showPhoto();
  // practice: say what it was, so it is clear that Nevio can be wrong
  const right = (a.nevio === 'routine') === (p.truth === 'benign');
  $('#pt-truth').textContent = `The biopsy: ${p.dx.toLowerCase()}, ${p.truth === 'benign' ? 'which is harmless' : 'a skin cancer'}. Nevio was ${right ? 'right' : 'wrong'} this time. You only see this in practice.`;
  $('#pt-truth').hidden = false;
  for (const x of $$('#pt-second input')) x.disabled = true;
  $('#pt-keep').hidden = true;
  $('#pt-next').textContent = warmUp + 1 < PRACTICE_PHOTOS.length ? 'Next practice photo' : 'Start the test';
  $('#pt-next').focus();
}

async function onward() {
  if (busy) return; // a double click
  busy = true;
  const last = warmUp + 1 >= PRACTICE_PHOTOS.length;
  if (last) warmUp = -1;
  const saved = await keep(); // the test itself is saved from here on
  busy = false;
  if (!saved) { warmUp = PRACTICE_PHOTOS.length - 1; return; }
  if (!last) warmUp++;
  seen = {};
  showPhoto();
}

// ---------------------------------------------------------------- finished
const table = (head, rows) => h('table', {}, h('thead', {}, h('tr', {}, head.map(x => h('th', { scope: 'col', text: x })))), h('tbody', {}, rows.map(r => h('tr', {}, r.map((x, i) => h(i ? 'td' : 'th', i ? { text: x } : { scope: 'row', text: x }))))));

function showDone() {
  only('pt-done');
  const count = (truth, k, want) => SET.photos.filter(p => (p.truth === 'benign') === (truth === 'benign') && refers(run.answers[p.id][k]) === want).length;
  const cancers = SET.photos.filter(p => p.truth !== 'benign').length, benign = IDS.length - cancers;
  $('#pt-mine').replaceChildren(table(['Your answers', 'Before Nevio', 'After Nevio'], [
    ['Skin cancers you referred', `${count('cancer', 'first', true)} of ${cancers}`, `${count('cancer', 'final', true)} of ${cancers}`],
    ["Harmless spots you didn't refer", `${count('benign', 'first', false)} of ${benign}`, `${count('benign', 'final', false)} of ${benign}`],
  ]));
  $('#pt-saved').textContent = '';
  window.scrollTo(0, 0);
  $('#pt-done-h').focus({ preventScroll: true });
}

// ---------------------------------------------------------------- everyone's results
async function loadFiles(e) {
  const problems = [];
  for (const f of e.target.files) {
    if (f.size > 5 * 1048576) { problems.push(`${f.name} is too large.`); continue; }
    const r = readTestCsv(await f.text(), SET.id, IDS);
    if (r.error) { problems.push(`${f.name}: ${r.error}`); continue; }
    files = files.filter(x => x.name !== f.name).concat({ name: f.name, runs: r.runs });
    if (r.skipped) problems.push(`${f.name}: ${plural(r.skipped, 'row')} didn't fit the format and ${r.skipped === 1 ? 'was' : 'were'} left out.`);
  }
  e.target.value = '';
  fail('#pt-files-error', problems.join(' '));
  await renderResults();
}

const whole = v => `${Math.round(v * 100)}%`;
const points = v => { const n = Math.round(v * 100); return `${n > 0 ? '+' : ''}${n}`; };
const cents = v => v.toFixed(2);
const signed = v => `${v >= 0.005 ? '+' : ''}${v.toFixed(2).replace('-0.00', '0.00')}`;

async function renderResults() {
  const mine = (await store.allTests()).filter(r => r.set === SET.id);
  const c = countable([...files.flatMap(f => f.runs), ...mine], IDS);
  $('#pt-clear').hidden = !files.length;
  $('#pt-src').textContent = files.length ? `This device and ${plural(files.length, 'file')}.` : `${plural(mine.filter(r => r.done).length, 'finished test')} on this device. Add the files clinicians sent back.`;
  const out = $('#pt-body'), sec = (title, ...kids) => h('section', { class: 'res-section' }, h('h2', { text: title }), ...kids);
  const left = [
    c.unfinished ? `${plural(c.unfinished, 'unfinished test')} left out.` : '',
    c.repeats ? `${plural(c.repeats, 'test')} from people who had taken it before left out.` : '',
    c.trials ? `${plural(c.trials, 'trial run')} left out.` : '',
  ].filter(Boolean).join(' ');
  if (!c.runs.length) { out.replaceChildren(h('p', { class: 'm', text: `No finished tests to show yet. ${left}` })); return; }

  const a = analyseTest(c.runs, SET.photos), few = a.readers < MIN_READERS, m = a.measures, d = m.auc.change;
  const show = (x, f) => (few ? f(x.p) : `${f(x.p)} (${f(x.lo)} to ${f(x.hi)})`);
  const verdict = few ? `${plural(a.readers, 'clinician')} so far. That's too few to say anything about others: ${MIN_READERS} is the least that gives a range, and a real answer needs more.`
    : d.lo > 0 ? 'Yes. These clinicians chose better after seeing Nevio, and by more than chance would explain.'
    : d.hi < 0 ? 'No. These clinicians chose worse after seeing Nevio, and by more than chance would explain.'
    : "Can't tell yet. The difference could still be chance.";
  const big = (v, l) => h('div', {}, h('b', { text: v }), h('span', { text: l }));
  const ch = a.changes;
  out.replaceChildren(
    c.kind === 'trial' ? h('p', { class: 'warn' }, h('b', { text: 'Trial runs only.' }), " They show the test works. They aren't results: don't quote them.") : '',
    sec('Does Nevio help?',
      h('p', { text: verdict }),
      h('div', { class: 'big' }, big(String(a.readers), a.readers === 1 ? 'clinician' : 'clinicians'), big(`${whole(m.sens.before.p)} to ${whole(m.sens.after.p)}`, 'of skin cancers referred, before to after'), big(`${whole(m.spec.before.p)} to ${whole(m.spec.after.p)}`, 'of harmless spots spared, before to after')),
      h('div', { class: 'table-wrap' }, table(['', 'Before Nevio', 'After Nevio', 'Change'], [
        ['Skin cancers referred (sensitivity)', show(m.sens.before, whole), show(m.sens.after, whole), show(m.sens.change, points)],
        ['Harmless spots spared (specificity)', show(m.spec.before, whole), show(m.spec.after, whole), show(m.spec.change, points)],
        ['Telling them apart (AUC)', show(m.auc.before, cents), show(m.auc.after, cents), show(m.auc.change, signed)],
      ])),
      h('p', { class: 'm', text: `${few ? '' : 'Brackets hold the 95% range. '}Changes are in percentage points, or in AUC, where 0.50 is guessing and 1.00 is perfect. The verdict goes by the AUC, which counts cancers caught and needless referrals together.${left ? ` ${left}` : ''}` }),
    ),
    sec('What changed',
      h('p', { text: `Clinicians changed ${ch.changed} of ${ch.answers} answers after seeing Nevio.` }),
      h('div', { class: 'table-wrap' }, table(['', 'For the better', 'For the worse'], [
        ['Skin cancers', `${ch.cancerCaught} now referred`, `${ch.cancerDropped} no longer referred`],
        ['Harmless spots', `${ch.benignSpared} no longer referred`, `${ch.benignReferred} now referred`],
      ])),
    ),
    sec('Referred, by kind',
      h('div', { class: 'table-wrap' }, table(['', 'Photos', 'Before Nevio', 'After Nevio', 'Nevio alone'], a.kinds.map(k => [k.label, String(k.photos), whole(k.before), whole(k.after), whole(k.nevio)]))),
      h('p', { class: 'm', text: 'The share sent for a referral: high is good for the cancers, low is good for the benign spots.' }),
    ),
    sec('Each clinician',
      h('div', { class: 'table-wrap' }, table(['Test', 'Cancers referred', 'Harmless spared', 'AUC'], a.each.map(e => [e.id, `${whole(e.before.sens)} to ${whole(e.after.sens)}`, `${whole(e.before.spec)} to ${whole(e.after.spec)}`, `${cents(e.before.auc)} to ${cents(e.after.auc)}`]))),
      h('p', { class: 'm', text: `Half of them finished in under ${Math.max(1, Math.ceil(a.minutes))} minutes.` }),
    ),
    h('details', { class: 'res-section' }, h('summary', { text: 'The answer for each photo (this spoils the test for you)' }),
      h('div', { class: 'table-wrap' }, table(['Photo', 'Biopsy', 'Kind', 'Referred before', 'Referred after', 'Credit'], SET.photos.map(p => {
        const share = k => `${c.runs.filter(r => refers(r.answers[p.id][k])).length} of ${c.runs.length}`;
        return [p.id, p.dx, SPOTS[p.truth], share('first'), share('final'), `${p.credit}, ${p.license}`];
      })))),
  );
}
