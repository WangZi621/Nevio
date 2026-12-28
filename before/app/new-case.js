// Recording a case: consent and photo (quality checked), details, the clinician's own decision, Nevio's
// suggestion, the final decision, then a case ID. The practice case runs the same steps on a sample photo
// and saves nothing.
import { toTensor, triage } from '/assets/nevio-model.js';
import { APP_VERSION, DESKTOP, MODEL_NAME, PRACTICE } from './config.js';
import { $, $$, h, ask, download, facts, label, pct, reduceMotion, screen } from './ui.js';
import { settings, changeSettings } from './state.js';
import { caseId, dayText, DAY_RE, HISTORY, LEVEL_LABEL, localDay, NEXT_STEPS, recheckOf, SITES } from './records.js';
import { checkPhoto, trimBlack } from './quality.js';
import { FRONT, BACK } from './body.js';
import { camOff, wireScope } from './scope.js';
import { copyNote, printNote, printPatientPage } from './note.js';
import { chartPicture, drawLook } from './insight.js';
import { DARK_SKIN, isDark, whyRows } from './explain.js';
import { connections as readConnections, networkPanel } from './network.js';
import * as engine from './engine.js';
import * as store from './store.js';

let W = null; // the case being recorded
export let practiced = false; // the practice case was finished before this device was set up
/** Is a case, or its saved screen, open? */
export const caseOpen = () => !!W;
export const unsaved = () => !!(W && W.dirty && !W.saved);
/** True if there is nothing to lose, or the person says so. */
export const mayLeave = () => !unsaved() || ask("Leave this case? It hasn't been saved.");
export const caseAddress = () => (W ? (W.practice ? 'practice' : 'new') : '');

// ---------------------------------------------------------------- wiring
export function wireCase({ onCameras }) {
  for (const [v, l] of SITES) $('#c-site').append(h('option', { value: v, text: l }));
  for (const [k, l] of HISTORY) $('#c-history').append(h('label', { class: 'field' }, h('span', { text: l }), h('select', { id: `c-${k}` }, h('option', { value: '', text: 'Not asked' }), h('option', { value: 'yes', text: 'Yes' }), h('option', { value: 'no', text: 'No' }))));
  for (const [v, l] of NEXT_STEPS) $('#c-next-row').append(h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'next', value: v }), h('span', { text: l })));
  wireNextStep();
  // the photo guide stays open until this person closes it
  $('#guide summary').addEventListener('click', () => { if (settings) changeSettings({ guideClosed: $('#guide').open }).catch(() => { /* asked again next time */ }); });
  const chosen = e => { const f = e.target.files[0]; e.target.value = ''; usePhoto(f); }; // cleared, so the same file can be chosen again
  $('#c-camera').addEventListener('change', chosen);
  // Dermatoscopes with their own software save a photo file: drag it onto the photo step, or copy and paste it.
  {
    const step1 = $('.step[data-step="1"]');
    const firstImage = list => [...(list || [])].find(f => f && /^image\//.test(f.type || '') || /\.(jpe?g|png|webp|hei[cf]|bmp|tiff?)$/i.test((f && f.name) || ''));
    step1.addEventListener('dragover', e => { e.preventDefault(); step1.classList.add('drop'); });
    step1.addEventListener('dragleave', e => { if (!step1.contains(e.relatedTarget)) step1.classList.remove('drop'); });
    step1.addEventListener('drop', e => {
      e.preventDefault(); step1.classList.remove('drop');
      const f = firstImage(e.dataTransfer && e.dataTransfer.files);
      if (f) return usePhoto(f);
      $('#e-1').textContent = "That isn't a photo Nevio can open. Use a JPEG or PNG."; $('#e-1').hidden = false;
    });
    // a photo dropped just outside the box must not open in the browser and lose the case
    for (const type of ['dragover', 'drop']) document.addEventListener(type, e => { if (!step1.contains(e.target)) e.preventDefault(); });
    document.addEventListener('paste', e => {
      const t = e.target, typing = t && (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'button', 'submit'].includes(t.type)));
      if (step1.offsetParent === null || typing) return;
      const f = firstImage([...((e.clipboardData && e.clipboardData.items) || [])].filter(i => i.kind === 'file').map(i => i.getAsFile()));
      if (f) { e.preventDefault(); usePhoto(f); }
    });
  }
  wireScope({ onPhoto: (b, scope) => usePhoto(b, { scope }), onChange: onCameras });

  // body map: the select is the control; the figures are a shortcut to it
  $('#bm-front').innerHTML = FRONT; // constants generated from the site's own figures
  $('#bm-back').innerHTML = BACK;
  for (const z of $$('.figs .z, .figs .hair')) {
    const site = z.dataset.site || 'head/neck';
    z.addEventListener('click', () => { $('#c-site').value = $('#c-site').value === site ? '' : site; paintBody(); if (W) W.dirty = true; });
    z.addEventListener('pointerenter', () => { $('#bm-name').textContent = label(SITES, site); });
    z.addEventListener('pointerleave', paintBody);
  }
  $('#c-site').addEventListener('change', paintBody);
  $('#c-skin').addEventListener('change', skinHint);

  // look closer at the photo
  const zoom = $('#zoom'), zoomImg = $('#c-img');
  zoom.addEventListener('pointermove', e => {
    const r = zoom.getBoundingClientRect();
    zoomImg.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
    zoom.classList.add('on');
  });
  zoom.addEventListener('pointerleave', () => zoom.classList.remove('on'));
  zoom.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') zoom.classList.remove('on'); });

  $('#n-replay').addEventListener('click', () => { if (network) network.replay(); });
  // the result: with or without where the model looked
  for (const b of $$('.seg button')) b.addEventListener('click', () => {
    for (const x of $$('.seg button')) x.setAttribute('aria-pressed', String(x === b));
    drawResultPhoto();
  });

  $('#c-file').addEventListener('change', chosen);
  $('#q-override').addEventListener('change', e => { if (W) { W.override = e.target.checked; W.dirty = true; } });
  $('#c-consent').addEventListener('change', () => { if (W) W.dirty = true; });
  $('#case-form').addEventListener('input', () => { if (W) W.dirty = true; });
  $('#case-form').addEventListener('submit', e => { e.preventDefault(); next(); });
  $('#back').addEventListener('click', () => goStep(W.step - 1));
  $('#saved-print').addEventListener('click', () => printNote(W.saved, $('#saved-photo').checked ? W.url : null));
  $('#saved-copy').addEventListener('click', () => copyNote(W.saved, $('#saved-copy-status')));
  $('#saved-patient').addEventListener('click', () => printPatientPage(W.saved));
  $('#saved-picture').addEventListener('click', () => $('#saved-pair').toBlob(b => {
    if (!b) { $('#saved-copy-status').textContent = "The picture couldn't be made on this device."; return; }
    download(`nevio-${W.saved.case_id}.jpg`, 'image/jpeg', b);
    $('#saved-copy-status').textContent = "Saved to this device's downloads. Once it's in the chart, delete it there.";
  }, 'image/jpeg', 0.92));
  // "New case" while already on #/new (say, right after saving one) changes no address, so start it here
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href="#/new"], a[href="#/practice"]');
    if (!a || location.hash !== a.getAttribute('href')) return;
    e.preventDefault();
    if (!mayLeave()) return;
    startCase(a.getAttribute('href') === '#/practice');
    screen.show('new');
  });
}

// ---------------------------------------------------------------- the steps
export function startCase(practice) {
  camOff();
  if (W && W.url) URL.revokeObjectURL(W.url);
  W = { practice, step: 1, dirty: false, saved: null, override: false, photo: 0, loading: false, seen: false, saving: false, run: null };
  $$('input[name="first"]').forEach(i => { i.disabled = false; });
  $('#first-locked').hidden = true;
  $('#case-form').reset();
  $('#case-form').hidden = false;
  $('#saved').hidden = true;
  $('#preview').hidden = true;
  $('#result').hidden = true;
  $('#scope-q').hidden = practice;
  $('#guide').open = !practice && !(settings && settings.guideClosed);
  showNextStep();
  skinHint();
  $('#r-changes').hidden = true;
  $('#saved-photo').checked = false;
  $('#saved-copy-status').textContent = '';
  for (const x of $$('.seg button')) x.setAttribute('aria-pressed', String(x.dataset.view === 'map'));
  paintBody();
  $('#practice-note').hidden = !practice;
  $('#practice-setup').hidden = !!settings;
  $('#h-new').textContent = practice ? 'Practice case' : 'New case';
  const consent = $('#c-consent');
  consent.disabled = practice;
  consent.checked = practice;
  $('#photo-pick').hidden = practice;
  $('#photo-hint').hidden = practice;
  for (const e of $$('[id^="e-"]')) e.hidden = true;
  goStep(1, false);
  if (practice) {
    fetch(`/img/demo/ISIC_${PRACTICE.id}.jpg`).then(r => { if (!r.ok) throw new Error(); return r.blob(); }).then(b => usePhoto(b, { practice: true }))
      .catch(() => { $('#e-1').textContent = "The sample photo didn't load. Check the connection, then start the practice case again."; $('#e-1').hidden = false; });
    writeDetails(PRACTICE.patient);
  }
  // Get the model ready while the photo is taken, where that can't slow the page down.
  if (engine.inBackground()) engine.prepare().catch(() => { /* said if it still fails at the result */ });
}

function goStep(n, focus = true) {
  if (n !== 1) camOff();
  W.step = n;
  W.at = performance.now(); // a second tap on Next right after this one is ignored
  for (const s of $$('.step')) s.hidden = Number(s.dataset.step) !== n;
  for (const li of $$('#steps li')) {
    const k = Number(li.dataset.step);
    li.className = k < n ? 'done' : k === n ? 'now' : '';
    if (k === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  }
  $('#back').hidden = n === 1;
  $('#next').textContent = n === 5 ? (W.practice ? 'Finish practice' : 'Save case') : 'Next';
  $('#next').disabled = n === 4 && !W.probs;
  if (n === 4) runNevio();
  if (n === 5) showNextStep();
  if (n === 5) $('#first-was').textContent = `Your decision before Nevio: ${LEVEL_LABEL[W.first]}. Nevio suggested: ${LEVEL_LABEL[triage(W.probs, W.alts).level]}.`;
  if (focus) $(`.step[data-step="${n}"] h2`).focus();
}

function stepError(n, msg) {
  const e = $(`#e-${n}`);
  e.textContent = msg || '';
  e.hidden = !msg;
  return !msg;
}

async function next() {
  // A double tap would otherwise run two steps at once and skip Details or the result.
  if (W.at && performance.now() - W.at < 400) return;
  const n = W.step;
  if (n === 1) {
    if (W.loading) return stepError(1, 'Wait for the photo to finish loading.');
    if (!$('#c-consent').checked) return stepError(1, 'Check the consent box first.');
    if (!W.bitmap) return stepError(1, 'Add a photo of the spot.');
    if (!W.quality.ok && !W.override) return stepError(1, 'Retake the photo, or check "Use this photo anyway".');
    W.source = ($('input[name="scope"]:checked') || {}).value;
    if (!W.source) return stepError(1, 'Say whether the photo was taken through a dermatoscope.');
    stepError(1);
  }
  if (n === 2) {
    const age = $('#c-age').value, size = $('#c-size').value;
    if ($('#c-age').validity.badInput) return stepError(2, 'Age must be a whole number from 1 to 110, or left blank.');
    if ($('#c-size').validity.badInput) return stepError(2, 'Diameter must be from 0.5 to 100 mm, or left blank.');
    if (age !== '' && !(Number(age) >= 1 && Number(age) <= 110 && Number.isInteger(Number(age)))) return stepError(2, 'Age must be a whole number from 1 to 110, or left blank.');
    if (size !== '' && !(Number(size) >= 0.5 && Number(size) <= 100)) return stepError(2, 'Diameter must be from 0.5 to 100 mm, or left blank.');
    stepError(2);
    const sig = JSON.stringify(readDetails());
    if (sig !== W.sig || (W.probs && sig !== JSON.stringify(W.details))) { W.sig = sig; W.probs = null; }
    // Score while the clinician decides. The result stays hidden until they have.
    if (!W.probs && engine.inBackground()) begin(W);
  }
  if (n === 3) {
    const v = W.seen ? W.first : ($('input[name="first"]:checked') || {}).value;
    if (!v) return stepError(3, 'Choose what you would do without Nevio.');
    stepError(3);
    W.first = v;
  }
  if (n === 4 && !W.probs) return;
  if (n === 5) {
    const v = ($('input[name="final"]:checked') || {}).value;
    if (!v) return stepError(5, 'Choose your final decision.');
    const step = ($('input[name="next"]:checked') || {}).value || '', day = $('#c-recheck').value;
    if (step === 'watch') {
      if (!DAY_RE.test(day)) return stepError(5, 'Set the date to recheck it by.');
      if (day <= localDay(new Date())) return stepError(5, 'The recheck date has to be after today.');
    }
    stepError(5);
    W.final = v;
    W.next = step;
    W.recheck = step === 'watch' ? day : '';
    return save();
  }
  goStep(n + 1);
}

// ---------------------------------------------------------------- photo
// A copy of the photo for the preview, small enough for any phone's canvas limit.
function toJpeg(bitmap) {
  const s = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * s);
  c.height = Math.round(bitmap.height * s);
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
  return new Promise(done => c.toBlob(done, 'image/jpeg', 0.92));
}

// `scope`: true when the photo came from the live view of a connected camera, not the device's own.
async function usePhoto(file, { practice = false, scope = false } = {}) {
  camOff();
  // The practice case scores its own sample photo only (nothing dropped or pasted onto it), and the
  // sample never lands in a real case.
  if (!file || !W || W.practice !== practice) return;
  if (W.step !== 1) return;
  // The decision before Nevio belongs to the photo it was made on.
  if (W.seen) { const e = $('#e-1'); e.textContent = "You've seen Nevio's result for this photo. Start a new case for a different photo."; e.hidden = false; return; }
  const w = W, mine = ++w.photo;
  const stale = () => W !== w || mine !== w.photo; // another case or another photo since
  const err = $('#e-1');
  err.hidden = true;
  w.loading = true;
  w.bitmap = w.tensor = w.probs = w.run = null;
  $('#preview').hidden = true;
  $('#q-override-row').hidden = true;
  let bitmap, trimmed = false;
  try {
    const whole = await createImageBitmap(file, { imageOrientation: 'from-image' });
    bitmap = await trimBlack(whole);
    trimmed = bitmap !== whole;
  } catch {
    if (stale()) return;
    w.loading = false;
    const name = file.name || '', type = file.type || '';
    err.textContent = /hei[cf]/i.test(type) || /\.hei[cf]$/i.test(name)
      ? "This browser can't open HEIC photos. On the iPhone, set Settings, Camera, Formats to Most Compatible, or use Take a photo here instead."
      : /tiff/i.test(type) || /\.tiff?$/i.test(name)
        ? "This browser can't open TIFF photos. In the dermatoscope's software, save or export the photo as a JPEG or PNG."
        : "This photo can't be read here. Use a JPEG or PNG photo.";
    err.hidden = false;
    return;
  }
  // what Nevio scores is what the preview shows: one still frame, even from an animated file
  const shown = (await toJpeg(bitmap)) || file;
  if (stale()) return;
  w.loading = false;
  if (W.url) URL.revokeObjectURL(W.url);
  W.url = URL.createObjectURL(shown);
  W.bitmap = bitmap;
  W.tensor = toTensor(bitmap);
  W.quality = checkPhoto(bitmap);
  W.probs = null;
  W.dirty = !practice;
  $('#c-img').src = W.url;
  $('#quality').replaceChildren(...W.quality.checks.map(c => h('li', { class: c.ok ? '' : 'bad' }, c.label, c.ok ? null : h('span', { text: c.note }))),
    ...(trimmed ? [h('li', {}, 'Black border cut off')] : []));
  $('#q-override-row').hidden = W.quality.ok;
  $('#q-override').checked = false;
  W.override = false;
  for (const i of $$('input[name="scope"]')) i.checked = (scope || practice) && i.value === 'dermatoscope';
  $('#guide').open = false;
  $('#preview').hidden = false;
}

// ---------------------------------------------------------------- details
function writeDetails(p) {
  $('#c-age').value = p.age ?? '';
  $('#c-sex').value = p.sex || '';
  $('#c-site').value = p.site || '';
  $('#c-mole').value = p.melanocytic && p.melanocytic !== 'unsure' ? p.melanocytic : '';
  $('#c-size').value = p.diameterMm ?? '';
  $('#c-skin').value = p.fitzpatrick ?? '';
  skinHint();
  paintBody();
}

function skinHint() { $('#c-skin-note').hidden = !isDark(Number($('#c-skin').value)); }
function paintBody() {
  const site = $('#c-site').value;
  for (const z of $$('.figs .z')) z.classList.toggle('on', z.dataset.site === site);
  for (const z of $$('.figs .hair')) z.classList.toggle('on', site === 'head/neck');
  $('#bm-name').textContent = site ? label(SITES, site) : 'Tap the body to pick the site';
}

function readDetails() {
  const p = {};
  const age = Number($('#c-age').value);
  if ($('#c-age').value !== '' && Number.isInteger(age)) p.age = age;
  p.sex = $('#c-sex').value || 'unknown';
  if ($('#c-site').value) p.site = $('#c-site').value;
  p.melanocytic = $('#c-mole').value || 'unsure';
  const size = $('#c-size').value === '' ? NaN : Number($('#c-size').value);
  if (Number.isFinite(size)) p.diameterMm = size;
  const skin = Number.parseInt($('#c-skin').value, 10);
  if (skin >= 1 && skin <= 6) p.fitzpatrick = skin;
  return p;
}

// The questions the model never learned from: notes for the clinician, never part of what is scored.
const readHistory = () => Object.fromEntries(HISTORY.map(([k]) => [k, $(`#c-${k}`).value]));

// ---------------------------------------------------------------- the next step
function wireNextStep() {
  for (const i of $$('input[name="next"]')) i.addEventListener('change', () => { showNextStep(); if (i.checked && i.value === 'watch') $('#c-recheck').focus(); });
  for (const i of $$('input[name="final"]')) i.addEventListener('change', showNextStep);
  $('#c-next-clear').addEventListener('click', () => { for (const i of $$('input[name="next"]')) i.checked = false; showNextStep(); $('input[name="next"]').focus(); });
  for (const b of $$('#c-recheck-row .chip')) b.addEventListener('click', () => {
    const now = new Date(), d = new Date(now.getFullYear(), now.getMonth() + Number(b.dataset.months), 1);
    d.setDate(Math.min(now.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); // January 31 plus a month is the end of February
    $('#c-recheck').value = localDay(d);
    if (W) W.dirty = true;
  });
}
function showNextStep() {
  const step = ($('input[name="next"]:checked') || {}).value || '', final = ($('input[name="final"]:checked') || {}).value;
  $('#c-next-clear').hidden = !step;
  $('#c-recheck-row').hidden = step !== 'watch';
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  $('#c-recheck').min = localDay(tomorrow);
  const nevio = W && W.probs ? triage(W.probs, W.alts).level : 'routine';
  const refers = final && final !== 'routine' ? 'You chose to refer this spot' : nevio !== 'routine' ? 'Nevio suggested referring this spot' : '';
  $('#c-watch-warn').hidden = step !== 'watch' || !refers;
  $('#c-watch-warn').textContent = refers ? `${refers}. Watching it instead can delay finding a cancer.` : '';
}

// ---------------------------------------------------------------- Nevio
const frame = () => new Promise(done => setTimeout(done, 30));

// One scoring run for this photo and these details, shared by whoever asks first.
const runKey = w => `${w.photo} ${w.sig}`;
function begin(w) {
  const key = runKey(w), details = readDetails();
  if (!w.run || w.run.key !== key) {
    w.run = { key, result: engine.score(w.tensor, details).then(r => ({ ...r, key, details })) };
    w.run.result.catch(() => { /* reported at the result */ });
  }
  return w.run.result;
}

async function runNevio() {
  if (W.probs) { renderScores(); return; }
  const w = W;
  const status = $('#run-status'), bar = $('#run-progress'), err = $('#e-4');
  err.hidden = true;
  $('#result').hidden = true;
  engine.follow(({ phase, loaded, total }) => {
    if (W !== w || w.step !== 4 || w.probs) return;
    bar.hidden = phase !== 'download' || DESKTOP;
    if (!bar.hidden) bar.value = Math.min(1, loaded / total);
    status.textContent = phase === 'ready' ? 'Scoring on this device' : phase === 'prepare' ? 'Preparing Nevio on this device'
      : phase === 'download' && !DESKTOP ? `Downloading Nevio, ${(loaded / 1048576).toFixed(1)} of ${(total / 1048576).toFixed(1)} MB` : 'Getting Nevio ready on this device';
  });
  let pending = null;
  try {
    await frame(); // so the line above is on screen first, if this browser has to score on the page
    const photo = w.photo;
    pending = begin(w);
    const r = await pending, p = r.details;
    if (w.photo !== photo || r.key !== runKey(w)) return; // the photo or details changed while this ran
    const blank = { sex: p.sex === 'unknown', age: p.age === undefined, site: !p.site, size: p.diameterMm === undefined, skin: !p.fitzpatrick || isDark(p.fitzpatrick), mole: p.melanocytic === 'unsure' };
    Object.assign(w, { probs: r.probs, map: r.map, photoOnly: r.photoOnly, given: Object.values(blank).some(b => !b), alts: r.alts, details: p, steps: null, inside: { net: r.net, ms: r.ms, blank, photo: w.bitmap } });
    if (W !== w) return;
    bar.hidden = true;
    status.textContent = '';
    if (w.step === 4) { renderScores(); $('#next').disabled = false; }
  } catch (e) {
    if (w.run && w.run.result === pending) w.run = null; // Back, then Next, starts over; an older run's failure leaves a newer run alone
    if (W !== w || w.step !== 4) return;
    bar.hidden = true;
    status.textContent = '';
    err.textContent = `${e && e.message ? e.message : 'Nevio could not run.'} Go back and try again.`;
    err.hidden = false;
  }
}

function drawResultPhoto() {
  if (!W || !W.bitmap) return;
  const map = $('.seg button[aria-pressed="true"]').dataset.view === 'map';
  drawLook($('#r-canvas'), W.bitmap, map ? W.map : null);
}

// The neural net beside the scores: the finished run's own numbers. The result is already on screen, and the
// connections (read from the model file, already on this device) join the drawing when they are ready.
let network = null, connections = null;
function showNetwork(w) {
  network ||= networkPanel({ canvas: $('#n-canvas'), read: $('#n-read'), reduced: () => reduceMotion.matches });
  const [m, b, o] = w.probs;
  $('#n-canvas').setAttribute('aria-label', `The neural network for this photo: the photo and the patient details each pass through their own layers, then join, ending at melanoma ${pct(m)}, other skin cancer ${pct(o)}, benign ${pct(b)}. Use the arrow keys to move between units.`);
  $('#n-time').textContent = `The model took ${(w.inside.ms / 1000).toFixed(1)} seconds. This is that run, slowed down.`;
  if (connections) return network.show(w.inside, connections);
  engine.weights().then(raw => { connections = readConnections(raw); }).catch(() => { /* drawn without lines */ }).then(() => { if (W === w && w.step === 4) network.show(w.inside, connections); });
}

function renderScores() {
  const t = triage(W.probs, W.alts);
  const word = $('#r-word');
  word.className = `suggestion ${t.level}`;
  word.textContent = t.title;
  for (const row of $$('#r-bars .bar-row')) {
    const v = W.probs[Number(row.dataset.k)];
    $('.v', row).textContent = pct(v);
    const fill = $('.fill', row);
    fill.style.width = reduceMotion.matches ? `${v * 100}%` : '0%';
    if (!reduceMotion.matches) requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${v * 100}%`; }));
  }
  $('#r-benign').hidden = t.level !== 'routine';
  $('#r-skin').hidden = !isDark(W.details.fitzpatrick);
  $('#r-skin-why').textContent = DARK_SKIN;
  showWhy(W);
  showNotes(readHistory());
  W.seen = true;
  $$('input[name="first"]').forEach(i => { i.disabled = true; });
  $('#first-locked').hidden = false;
  const failed = W.quality.checks.filter(c => !c.ok).map(c => c.label.toLowerCase());
  $('#r-quality').hidden = !failed.length;
  $('#r-quality').textContent = failed.length ? `This photo failed a check (${failed.join(', ')}), so these scores may be wrong. If you can, retake it in a new case.` : '';
  $('#r-scope').hidden = W.source !== 'camera';
  $('#result').hidden = false;
  drawResultPhoto();
  showNetwork(W);
  showSteps(W, t.level);
}

function showWhy(w) { $('#r-why').replaceChildren(...facts(whyRows(w))); }

// What the clinician noted and the scores don't know.
function showNotes(noted) {
  const yes = HISTORY.filter(([k]) => noted[k] === 'yes').map(([k]) => k), box = $('#r-notes');
  const risk = [yes.includes('family_history') && 'a family history of melanoma', yes.includes('sun_exposure') && 'lots of sun exposure'].filter(Boolean);
  const lines = [];
  if (risk.length) lines.push(`You noted ${risk.join(' and ')}. ${risk.length > 1 ? 'Both raise' : 'It raises'} the risk of melanoma, and Nevio's scores don't count ${risk.length > 1 ? 'them' : 'it'}.`);
  if (yes.includes('cream')) lines.push('You noted cream on the spot. It can change how the spot looks in the photo. If you can, wipe it off and photograph it again in a new case.');
  box.hidden = !lines.length;
  box.replaceChildren(...lines.flatMap((l, i) => (i ? [h('br'), l] : [l])));
}

// The details added one at a time, each a real run of the model. Shown after the scores, so it never
// holds up the case.
async function showSteps(w, level) {
  const box = $('#r-changes'), status = $('#r-steps-status'), list = $('#r-steps');
  if (!w.given) { box.hidden = true; return; }
  box.hidden = false;
  list.replaceChildren();
  status.hidden = false;
  status.textContent = 'Working this out';
  const probs = w.probs;
  if (!w.steps) {
    if (!engine.inBackground()) await frame();
    const found = await engine.steps(w.tensor, w.details, w.photoOnly, probs).catch(() => null);
    if (w.probs === probs) w.steps = found;
  }
  if (W !== w || w.probs !== probs) return;
  if (!w.steps || w.steps.length < 2) { box.hidden = true; return; }
  status.hidden = true;
  showWhy(w); // now it can say which detail moved it most
  const short = { urgent: 'Urgent', review: 'Review', routine: 'Routine' };
  list.replaceChildren(...w.steps.map((s, i) => {
    const at = i === w.steps.length - 1 ? level : triage(s.probs).level;
    const fill = h('i', { class: 'fill' });
    fill.style.width = `${s.probs[0] * 100}%`;
    return h('li', {}, h('span', { text: s.label }), h('div', { class: 'track' }, fill, h('b', { class: 'cut' })),
      h('span', { class: 'v' }, `${pct(s.probs[0])} `, h('span', { class: `tag ${at}`, text: short[at] })));
  }));
}

// ---------------------------------------------------------------- saving
async function save() {
  if (W.saving || W.saved) return; // a double click saves one case
  W.saving = true;
  const p = W.details, q = W.quality, t = triage(W.probs, W.alts), tp = triage(W.photoOnly);
  const build = (s, seq) => {
    const now = new Date().toISOString();
    return {
      case_id: caseId(s.site, s.device, seq), site: s.site, device: s.device, clinician: s.clinician || '',
      created: now, updated: now, model: MODEL_NAME, app: APP_VERSION,
      age: p.age, sex: p.sex === 'unknown' ? '' : p.sex, body_site: p.site || '', looks_like_mole: p.melanocytic || 'unsure',
      diameter_mm: p.diameterMm, skin_type: p.fitzpatrick,
      photo_source: W.source, photo_quality_ok: q.ok, photo_quality_override: !q.ok && W.override,
      sharpness: q.metrics.sharpness, brightness: q.metrics.mean, contrast: q.metrics.contrast,
      nevio_melanoma: W.probs[0], nevio_benign: W.probs[1], nevio_other: W.probs[2], nevio_suggestion: t.level,
      photo_only_melanoma: W.photoOnly[0], photo_only_benign: W.photoOnly[1], photo_only_other: W.photoOnly[2], photo_only_suggestion: tp.level,
      clinician_first: W.first, clinician_final: W.final, next_step: W.next, recheck: W.recheck, ...readHistory(),
      derm_seen: 'pending', derm_urgency: '', derm_diagnosis: '', biopsy: '',
    };
  };
  let rec;
  if (W.practice) {
    rec = { ...build(settings || { site: '', device: '' }, 0), case_id: 'PRACTICE' };
  } else {
    try {
      rec = await store.addCase(build);
    } catch (e) {
      W.saving = false;
      return stepError(5, `The case wasn't saved: ${e && e.message ? e.message : 'storage failed'}. Try again.`);
    }
  }
  W.saved = rec;
  W.dirty = false;
  if (W.practice) {
    practiced = true;
    if (settings && !settings.practiced) await changeSettings({ practiced: true });
  }
  $('#case-form').hidden = true;
  $('#saved').hidden = false;
  $('#saved-title').textContent = W.practice ? 'Practice finished' : 'Case saved';
  $('#saved-id').textContent = W.practice ? 'PRACTICE' : rec.case_id;
  chartPicture($('#saved-pair'), W.bitmap, W.map, rec.case_id);
  const back = recheckOf(rec);
  $('#saved-next').hidden = !back;
  $('#saved-next').textContent = back ? `Recheck by ${dayText(back)}. ${W.practice ? 'With a real case, Nevio shows this on Home.' : "Nevio shows this on Home but can't remind anyone, so put it in your own recall list too."}` : '';
  $('#saved p').textContent = W.practice
    ? 'Nothing was saved. With your own photo, you get a case ID here and can come back to it.'
    : 'Keep this case ID if you want to add a result later.';
  $('#saved-new').textContent = !W.practice ? 'Next case' : settings ? 'Try your own photo' : 'Set up this device';
  $('#saved-done').hidden = !settings;
  $('#saved h2').focus();
}
