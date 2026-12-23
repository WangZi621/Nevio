// Nevio pilot app: for clinics trying Nevio (test version, not for patient care). Runs entirely on this device.
//
//   Set up      site code, optional clinician code, "this is a test" (put the study's checks back
//               before any patient: see CLAUDE.md)
//   Home        start a case, check the dermatoscope, what is waiting for a result
//   New case    consent and photo (quality checked), details, the clinician's own decision, Nevio's
//               suggestion, the clinician's final decision, then a case ID for the patient's record
//   Cases       every case on this device; open one to add the dermatologist's decision and biopsy
//   Results     is Nevio working: this device's cases, plus any sites' export files loaded here
//   Data        the monthly de-identified export, a full backup for the clinic, restore, erase
//
// Text from the person using the app only ever reaches the page as text (textContent, .value).
import { loadModel, toTensor, encodeMetadata, UNKNOWN, predict, triage, unsureAlts, unsureNote } from '/assets/nevio-model.js';
import { checkPhoto, trimBlack } from './quality.js';
import { cameraPanel, cameraSupported, cameras, likelyScope } from './camera.js';
import { predictWithAttention, drawLook, detailSteps } from './insight.js';
import { networkPanel, loadWeights } from './network.js';
import { FRONT, BACK } from './body.js';
import * as store from './store.js';
import { chartNote, fhirBundle, fromBackup, LEVEL_LABEL, SITES, DIAGNOSES, BIOPSY, DERM_SEEN, CASE_ID_RE, SITE_RE, caseId, toCsv, fromCsv, mergeCases } from './records.js';
import { analyse, describe, truthOf, MIN_N } from './stats.js';

const APP_VERSION = '2026-12-23b';
const MODEL_NAME = 'nevio-research-v3';
// The Windows app (desktop/) serves these same files from the installation itself, so there is nothing to
// install or cache, and it says so instead.
const DESKTOP = location.protocol === 'nevio:';
const ask = message => (window.nevioDesktop ? window.nevioDesktop.confirm(message) : window.confirm(message));
const MODEL_URL = '/assets/model/nevio-research-v3.onnx';
// the runtime's own files: all of them, or the model can't run offline (and a failed one can't be retried once started)
const RUNTIME = ['/assets/ort/ort-wasm-simd-threaded.mjs', '/assets/ort/ort-wasm-simd-threaded.wasm'];
const PRACTICE = { id: '5700648', patient: { age: 65, sex: 'female', site: 'head/neck', melanocytic: 'yes' } };

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
function h(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}
const pct = v => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '');
const label = (list, v) => (list.find(([k]) => k === v) || [, ''])[1];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

let settings = null;
let W = null;            // the case being recorded
let extra = [];          // export files loaded into Results: [{ name, cases }]
let current = '';        // the view on screen

// ---------------------------------------------------------------- start
boot();
async function boot() {
  fillSelect($('#c-site'), SITES);
  fillSelect($('#o-seen'), DERM_SEEN);
  fillSelect($('#o-diag'), DIAGNOSES, true);
  fillSelect($('#o-biopsy'), BIOPSY, true);
  document.documentElement.classList.toggle('desktop', DESKTOP);
  if ('serviceWorker' in navigator && !DESKTOP) {
    // updateViaCache 'none': the browser always asks the server for a newer sw.js, never its own HTTP cache.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('/app/sw.js', { scope: '/app/', updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
    // When a new version takes over, reload once so its files are in use, unless a case is being entered.
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded || (current === 'new' && W)) return; // never over a case or its saved screen
      reloaded = true; location.reload();
    });
    navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'cached') showReady(); });
  }
  try {
    settings = await store.getSettings();
  } catch {
    $('#booting').textContent = DESKTOP ? "Nevio can't open its saved cases on this computer. Write to hello@nevio.systems before reinstalling: don't delete anything yet."
      : "This browser won't let Nevio store cases (private browsing can do this). Open it in a normal window.";
    return;
  }
  $('#booting').hidden = true;
  wire();
  route();
}

function fillSelect(sel, list, keepFirst = false) {
  if (!keepFirst && sel.id !== 'c-site') sel.replaceChildren();
  for (const [v, l] of list) sel.append(h('option', { value: v, text: l }));
}

// ---------------------------------------------------------------- routing
const TITLES = { setup: 'Set up', home: 'Home', scope: 'Dermatoscope', cases: 'Cases', new: 'New case', case: 'Case', results: 'Results', data: 'Data', help: 'Help' };
let skipReset = false;
let camOff = () => {}; // set when the dermatoscope camera panel exists
let checkCam = null;   // the camera on the "check the dermatoscope" screen
let practiced = false; // the practice case was finished before this device was set up

let turn = 0; // the latest screen change
async function route() {
  const mine = ++turn, stale = () => mine !== turn; // an earlier change still reading storage must not draw over it
  const [name = '', arg = ''] = location.hash.replace(/^#\/?/, '').split('/');
  const sameCase = W && name === (W.practice ? 'practice' : 'new');
  if (current === 'new' && W && W.dirty && !W.saved && !sameCase) {
    if (!ask("Leave this case? It hasn't been saved.")) { skipReset = true; location.hash = W.practice ? '#/practice' : '#/new'; return; }
  }
  // The practice case needs no setup: it only ever scores its own sample photo and saves nothing.
  if (!settings && name !== 'practice') return show('setup');
  switch (name) {
    case 'new': case 'practice':
      if (!skipReset) startCase(name === 'practice');
      skipReset = false;
      return show('new');
    case 'case': { let id = ''; try { id = decodeURIComponent(arg); } catch { /* a broken address */ } return openCase(id, stale); }
    case 'results': await renderResults(); if (!stale()) show('results'); return;
    case 'data': renderData(); return show('data');
    case 'help': $('#versions').textContent = `App ${APP_VERSION}, model ${MODEL_NAME}, site ${settings.site}, device ${settings.device}.`; return show('help');
    case 'setup': return show('setup');
    case 'scope': show('scope'); if (checkCam) checkCam.start(); return;
    case 'cases': await renderCases(); if (!stale()) show('cases'); return;
    default: await renderHome(); if (!stale()) show('home');
  }
}

function show(name) {
  current = name;
  for (const v of $$('.view')) v.hidden = v.id !== `v-${name}`;
  const nav = $('#nav');
  nav.hidden = !settings;
  for (const a of $$('a', nav)) {
    const on = a.dataset.nav === name || (name === 'case' && a.dataset.nav === 'cases') || (name === 'scope' && a.dataset.nav === 'home');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const chip = $('#site-chip');
  chip.hidden = !settings;
  if (settings) chip.textContent = `Site ${settings.site}${settings.clinician ? `, ${settings.clinician}` : ''}`;
  document.title = `${TITLES[name] || 'Nevio'} | Nevio pilot`;
  showInstall();
  window.scrollTo(0, 0);
  $('#main').focus({ preventScroll: true });
}

// ---------------------------------------------------------------- setup
function wire() {
  // Joining from the sign-in page brings the site code along (?site=S01): fill it in, then tidy the address.
  // the code from the sign-up link, or the one this browser was given when the request was sent
  let kept = '';
  try { kept = localStorage.getItem('nevio-site') || ''; } catch (e) { /* no storage */ }
  const fromJoin = String(new URLSearchParams(location.search).get('site') || kept).toUpperCase();
  if (SITE_RE.test(fromJoin) && !$('#s-site').value) $('#s-site').value = fromJoin;
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', e => { if (W && W.dirty && !W.saved) { e.preventDefault(); e.returnValue = ''; } });

  $('#setup-form').addEventListener('submit', async e => {
    e.preventDefault();
    const site = $('#s-site').value.trim().toUpperCase();
    const clinician = $('#s-clin').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const err = $('#setup-error');
    const fail = (msg, focus) => { err.textContent = msg; err.hidden = false; focus.focus(); };
    if (!SITE_RE.test(site)) return fail('Enter your site code, like S01. It was shown when you sent the pilot request.', $('#s-site'));
    if (!$('#s-understand').checked) return fail('Check the box to continue.', $('#s-understand'));
    err.hidden = true;
    const old = settings || {};
    const next = { site, clinician, device: old.device || deviceTag(), seq: old.seq || 0, created: old.created || new Date().toISOString(), understood: true, practiced: old.practiced || practiced, scopeChecked: !!old.scopeChecked };
    try { await store.saveSettings(next); } catch { return fail("This device couldn't save the setup. Free up some space, then try again.", $('#s-site')); }
    settings = await store.getSettings();
    store.persist();
    location.hash = '#/home';
    route();
  });

  // cases list filters
  for (const b of $$('.filters .chip')) b.addEventListener('click', () => {
    for (const x of $$('.filters .chip')) x.setAttribute('aria-pressed', String(x === b));
    renderCases();
  });

  // new case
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
  // A dermatoscope plugged in by USB usually shows up as a camera (a USB video device): live view with
  // focus and light checks, pick the device, capture one frame at full resolution. See camera.js.
  if (cameraSupported()) {
    const panel = $('#scope-cam'), scopeBtn = $('#c-scope'), shot = $('#cam-shot');
    const live = cameraPanel({
      video: $('#cam-video'), pick: $('#cam-pick'), note: $('#cam-note'), meter: $('#cam-meter'),
      onReady: ok => { shot.disabled = !ok; if (ok) shot.scrollIntoView({ block: 'nearest' }); }, // Capture is often below the fold on a laptop
    });
    checkCam = cameraPanel({
      video: $('#check-video'), pick: $('#check-pick'), note: $('#check-note'), meter: $('#check-meter'),
      onReady: async ok => {
        if (!ok || !settings || settings.scopeChecked) return;
        settings = { ...settings, scopeChecked: true };
        await store.saveSettings(settings);
      },
    });
    const closePanel = () => { live.stop(); panel.hidden = true; scopeBtn.setAttribute('aria-expanded', 'false'); };
    // Never leave the camera on behind the user's back: stop it when they leave, hide the tab or close the app.
    camOff = () => { closePanel(); checkCam.stop(); };
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') { closePanel(); scopeBtn.focus(); } });
    addEventListener('hashchange', () => {
      if (!/^#\/?(new|practice)\b/.test(location.hash)) closePanel();
      if (!/^#\/?scope\b/.test(location.hash)) checkCam.stop();
    });
    addEventListener('pagehide', camOff);
    document.addEventListener('visibilitychange', () => { if (document.hidden) camOff(); });
    scopeBtn.hidden = false;
    scopeBtn.addEventListener('click', () => { panel.hidden = false; scopeBtn.setAttribute('aria-expanded', 'true'); $('#cam-pick').focus(); live.start(); });
    $('#cam-close').addEventListener('click', () => { closePanel(); scopeBtn.focus(); });
    $('#check-again').addEventListener('click', () => checkCam.start());
    shot.addEventListener('click', async () => {
      const b = await live.capture();
      if (!b) return;
      closePanel(); scopeBtn.focus(); usePhoto(b);
    });
    navigator.mediaDevices.addEventListener('devicechange', () => { if (current === 'home') cameraStatus(); });
  } else {
    $('#check-cam').replaceChildren(h('p', { text: "This browser can't show a camera. Save the photo with the dermatoscope's own software, then use Choose a photo." }));
  }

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

  if (window.nevioDesktop && window.nevioDesktop.signOut) {
    $('#signout').hidden = false;
    $('#signout').addEventListener('click', () => window.nevioDesktop.signOut());
  }
  $('#c-file').addEventListener('change', chosen);
  $('#q-override').addEventListener('change', e => { if (W) { W.override = e.target.checked; W.dirty = true; } });
  $('#c-consent').addEventListener('change', () => { if (W) W.dirty = true; });
  $('#case-form').addEventListener('input', () => { if (W) W.dirty = true; });
  $('#case-form').addEventListener('submit', e => { e.preventDefault(); next(); });
  $('#back').addEventListener('click', () => goStep(W.step - 1));
  $('#saved-print').addEventListener('click', () => printNote(W.saved, $('#saved-photo').checked ? W.url : null));
  // "New case" while already on #/new (say, right after saving one) changes no address, so start it here
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href="#/new"], a[href="#/practice"]');
    if (!a || location.hash !== a.getAttribute('href')) return;
    e.preventDefault();
    if (W && W.dirty && !W.saved && !ask("Leave this case? It hasn't been saved.")) return;
    startCase(a.getAttribute('href') === '#/practice');
    show('new');
  });

  // one case
  $('#outcome-form').addEventListener('submit', saveOutcome);
  $('#case-print').addEventListener('click', () => printNote(openRecord));
  $('#case-copy').addEventListener('click', () => copyNote(openRecord, $('#case-copy-status')));
  $('#saved-copy').addEventListener('click', () => copyNote(W.saved, $('#saved-copy-status')));
  $('#case-fhir').addEventListener('click', () => download(`nevio-${openRecord.case_id}-fhir.json`, 'application/fhir+json', JSON.stringify(fhirBundle(openRecord), null, 2)));
  $('#case-delete').addEventListener('click', () => { $('#case-delete-yes').hidden = false; $('#case-delete-yes').focus(); });
  $('#case-delete-yes').addEventListener('click', async () => { await store.deleteCase(openRecord.case_id); location.hash = '#/cases'; });

  // results
  $('#src-files').addEventListener('change', loadFiles);
  $('#src-clear').addEventListener('click', async () => { extra = []; $('#src-error').hidden = true; await renderResults(); });
  $('#res-print').addEventListener('click', () => window.print());

  // data
  $('#d-export').addEventListener('click', exportStudy);
  $('#d-backup').addEventListener('click', backup);
  $('#d-restore').addEventListener('change', restoreBackup);
  $('#d-erase').addEventListener('click', () => { $('#d-erase-yes').hidden = false; $('#d-erase-yes').focus(); });
  $('#d-erase-yes').addEventListener('click', async () => { await store.eraseAll(); settings = null; extra = []; location.hash = '#/setup'; route(); });

  // install
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; showInstall(); });
  window.addEventListener('appinstalled', () => { installPrompt = null; showInstall(); });
  $('#install-btn').addEventListener('click', async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; showInstall(); });
  window.addEventListener('afterprint', () => document.body.classList.remove('print-note'));
}

function deviceTag() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const b = crypto.getRandomValues(new Uint8Array(2));
  return letters[b[0] % letters.length] + letters[b[1] % letters.length];
}

// ---------------------------------------------------------------- home
const daysAgo = iso => {
  const n = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  return n < 1 ? 'today' : n === 1 ? '1 day ago' : `${n} days ago`;
};

async function renderHome() {
  const all = await store.allCases();
  const waiting = all.filter(c => !truthOf(c)).sort((a, b) => String(a.created).localeCompare(String(b.created)));
  $('#h-waiting').replaceChildren(...waiting.slice(0, 6).map(c => h('li', {},
    h('a', { href: `#/case/${c.case_id}`, text: c.case_id }),
    h('span', { class: `tag ${c.clinician_final}`, text: LEVEL_LABEL[c.clinician_final] || '' }),
    h('span', { class: 'age', text: c.created ? daysAgo(c.created) : c.year || '' }),
  )), ...(waiting.length > 6 ? [h('li', {}, h('a', { href: '#/cases', text: `${waiting.length - 6} more in Cases` }))] : []));
  $('#h-waiting-empty').hidden = waiting.length > 0;
  const steps = [
    ['Set up this device', true],
    ['Practice with a sample photo', !!settings.practiced],
    ['Check the dermatoscope', !!settings.scopeChecked],
    ['Try your own photo', all.length > 0],
  ];
  $('#h-checklist').replaceChildren(...steps.map(([text, done]) => h('li', { class: done ? 'done' : '' }, text, h('span', { class: 'sr', text: done ? ' (done)' : ' (to do)' }))));
  const since = settings.lastExport ? daysAgo(settings.lastExport) : '';
  $('#st-export').replaceChildren(since ? `Last exported ${since}` : 'Nothing exported');
  cameraStatus();
  showReady();
}

async function cameraStatus() {
  const line = $('#st-cam');
  const link = text => h('a', { href: '#/scope', text });
  let cams = [];
  try { cams = await cameras(); } catch { /* not allowed to look */ }
  if (!cameraSupported()) line.replaceChildren('Choose a saved photo on this device');
  else if (!cams.length) line.replaceChildren('No camera found. ', link('Check'));
  else if (cams.every(c => !c.label)) line.replaceChildren('A camera is connected. ', link('Check it'));
  else {
    const scope = likelyScope(cams);
    line.replaceChildren(scope ? `${scope.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '')} ` : "Only this device's own camera. ", link('Check'));
  }
}

// ---------------------------------------------------------------- cases
let installPrompt = null;
async function renderCases() {
  const all = await store.allCases();
  const done = c => !!truthOf(c);
  const filter = ($('.filters .chip[aria-pressed="true"]') || {}).dataset?.filter || 'all';
  $('#n-all').textContent = all.length;
  $('#n-open').textContent = all.filter(c => !done(c)).length;
  $('#n-done').textContent = all.filter(done).length;
  const list = all.filter(c => filter === 'all' || (filter === 'open' ? !done(c) : done(c)));
  const body = $('#cases-body');
  body.replaceChildren(...list.map(c => h('tr', { role: 'row' },
    h('td', { role: 'cell' }, h('a', { href: `#/case/${c.case_id}`, text: c.case_id })),
    h('td', { role: 'cell', text: c.created ? new Date(c.created).toLocaleDateString() : c.year || '' }),
    h('td', { role: 'cell', 'data-label': 'Nevio' }, h('span', { class: `tag ${c.nevio_suggestion}`, text: LEVEL_LABEL[c.nevio_suggestion] || '' })),
    h('td', { role: 'cell', 'data-label': 'Final decision' }, h('span', { class: `tag ${c.clinician_final}`, text: LEVEL_LABEL[c.clinician_final] || '' })),
    h('td', { role: 'cell', 'data-label': 'Outcome', ...(done(c) ? { text: outcomeText(c) } : { class: 'pending', text: 'Needs an outcome' }) }),
  )));
  $('#cases-table').hidden = !list.length;
  $('#cases-empty').hidden = all.length > 0;
}

function outcomeText(c) {
  if (c.biopsy && !['not_done', 'pending'].includes(c.biopsy)) return `Biopsy: ${label(BIOPSY, c.biopsy).toLowerCase()}`;
  if (c.derm_diagnosis) return `Dermatologist: ${label(DIAGNOSES, c.derm_diagnosis).toLowerCase()}`;
  return '';
}

async function showReady() {
  const line = $('#ready');
  if (!line) return;
  if (DESKTOP) { line.textContent = 'Ready to work without internet. Cases are stored on this computer only.'; return; }
  let cached = false;
  try { cached = !!window.caches && (await Promise.all([MODEL_URL, ...RUNTIME].map(u => caches.match(u)))).every(Boolean); } catch { /* no cache access */ }
  line.textContent = cached
    ? 'Ready to work without internet. Cases are stored on this device only.'
    : 'Getting ready to work without internet: the model downloads once (about 35 MB). Stay online for the first case.';
}

function showInstall() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const box = $('#install');
  // offered on the first screens only, so it never sits on top of a case
  box.hidden = DESKTOP || standalone || !['setup', 'home'].includes(current);
  if (box.hidden) return;
  $('#install-btn').hidden = !installPrompt;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const safari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(ua);
  $('#install-hint').textContent = installPrompt ? '' : ios
    ? 'Tap Share, then Add to Home Screen.'
    : safari ? 'In Safari, choose File, then Add to Dock.' : 'In Chrome or Edge, choose Install in the address bar or the browser menu.';
}

// ---------------------------------------------------------------- new case
function startCase(practice) {
  camOff();
  if (W && W.url) URL.revokeObjectURL(W.url);
  W = { practice, step: 1, dirty: false, saved: null, override: false, photo: 0, loading: false, seen: false, saving: false };
  $$('input[name="first"]').forEach(i => { i.disabled = false; });
  $('#first-locked').hidden = true;
  $('#case-form').reset();
  $('#case-form').hidden = false;
  $('#saved').hidden = true;
  $('#preview').hidden = true;
  $('#result').hidden = true;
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
    fetch(`/img/demo/ISIC_${PRACTICE.id}.jpg`).then(r => { if (!r.ok) throw new Error(); return r.blob(); }).then(b => usePhoto(b, true))
      .catch(() => { $('#e-1').textContent = "The sample photo didn't load. Check the connection, then start the practice case again."; $('#e-1').hidden = false; });
    writeDetails(PRACTICE.patient);
  }
}

function writeDetails(p) {
  $('#c-age').value = p.age ?? '';
  $('#c-sex').value = p.sex || '';
  $('#c-site').value = p.site || '';
  $('#c-mole').value = p.melanocytic && p.melanocytic !== 'unsure' ? p.melanocytic : '';
  $('#c-size').value = p.diameterMm ?? '';
  $('#c-skin').value = p.fitzpatrick ?? '';
  paintBody();
}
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

// A copy of the photo for the preview, small enough for any phone's canvas limit.
function toJpeg(bitmap) {
  const s = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * s);
  c.height = Math.round(bitmap.height * s);
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
  return new Promise(done => c.toBlob(done, 'image/jpeg', 0.92));
}

async function usePhoto(file, practice = false) {
  camOff();
  // The practice case scores its own sample photo only (nothing dropped or pasted onto it), and the
  // sample never lands in a real case.
  if (!file || !W || W.practice !== practice) return;
  if (W.step !== 1) return;
  const w = W, mine = ++w.photo;
  const stale = () => W !== w || mine !== w.photo; // another case or another photo since
  const err = $('#e-1');
  err.hidden = true;
  w.loading = true;
  w.bitmap = w.tensor = w.probs = null;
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
  $('#preview').hidden = false;
}

function goStep(n, focus = true) {
  if (n !== 1) camOff();
  W.step = n;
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
  const n = W.step;
  if (n === 1) {
    if (W.loading) return stepError(1, 'Wait for the photo to finish loading.');
    if (!$('#c-consent').checked) return stepError(1, 'Check the consent box first.');
    if (!W.bitmap) return stepError(1, 'Add a photo of the spot.');
    if (!W.quality.ok && !W.override) return stepError(1, 'Retake the photo, or check "Use this photo anyway".');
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
    stepError(5);
    W.final = v;
    return save();
  }
  goStep(n + 1);
}

const frame = () => new Promise(done => setTimeout(done, 30));

async function runNevio() {
  if (W.probs) { renderScores(); return; }
  const w = W;
  const status = $('#run-status'), bar = $('#run-progress'), err = $('#e-4');
  err.hidden = true;
  $('#result').hidden = true;
  try {
    if (!('WebAssembly' in window)) throw new Error('This browser cannot run Nevio (no WebAssembly). Use a recent Chrome, Edge, Safari or Firefox.');
    status.textContent = 'Getting Nevio ready on this device';
    // Fetched before the runtime starts: if one fails now, Back then Next can simply try again.
    await Promise.all(RUNTIME.map(async u => { const res = await fetch(u); if (!res.ok) throw new Error('Part of Nevio did not download.'); await res.arrayBuffer(); }));
    const session = await loadModel({
      onProgress(loaded, total) { if (DESKTOP) return; bar.hidden = false; bar.value = Math.min(1, loaded / total); status.textContent = `Downloading Nevio, ${(loaded / 1048576).toFixed(1)} of ${(total / 1048576).toFixed(1)} MB`; },
      onPreparing() { bar.removeAttribute('value'); status.textContent = 'Preparing Nevio on this device'; },
    });
    bar.hidden = true;
    status.textContent = 'Scoring on this device';
    await frame();
    if (W !== w || !w.tensor) return;
    const p = readDetails(), photo = w.photo, tensor = w.tensor;
    const given = encodeMetadata(p).some((v, i) => v !== encodeMetadata(UNKNOWN)[i]);
    const step = w.step;
    const { probs, map, net, ms } = await predictWithAttention(session, tensor, encodeMetadata(given ? p : UNKNOWN));
    const photoOnly = given ? await predict(session, tensor, encodeMetadata(UNKNOWN)) : probs;
    const alts = await unsureAlts(session, tensor, given ? p : UNKNOWN);
    if (w.photo !== photo) return; // the photo was swapped while this ran
    const blank = { sex: p.sex === 'unknown', age: p.age === undefined, site: !p.site, size: p.diameterMm === undefined, skin: !p.fitzpatrick, mole: p.melanocytic === 'unsure' };
    Object.assign(w, { probs, map, photoOnly, alts, details: p, session, steps: null, inside: { net, ms, blank, photo: w.bitmap } });
    if (W !== w) return;
    status.textContent = '';
    if (w.step === step) { renderScores(); $('#next').disabled = false; }
  } catch (e) {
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
  loadWeights(MODEL_URL).then(c => { connections = c; }).catch(() => { /* drawn without lines */ }).then(() => { if (W === w && w.step === 4) network.show(w.inside, connections); });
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
  const po = W.photoOnly, same = po === W.probs;
  const note = unsureNote(t);
  $('#r-photo-only').textContent = (note ? note + ' ' : '') + (same ? 'No patient details were given, so this is from the photo alone.'
    : `From the photo alone: melanoma ${pct(po[0])}, other skin cancer ${pct(po[2])}, benign ${pct(po[1])} (${LEVEL_LABEL[triage(po).level]}).`);
  W.seen = true;
  $$('input[name="first"]').forEach(i => { i.disabled = true; });
  $('#first-locked').hidden = false;
  const failed = W.quality.checks.filter(c => !c.ok).map(c => c.label.toLowerCase());
  $('#r-quality').hidden = !failed.length;
  $('#r-quality').textContent = failed.length ? `This photo failed a check (${failed.join(', ')}), so these scores may be wrong. Retake it if you can.` : '';
  $('#result').hidden = false;
  drawResultPhoto();
  showNetwork(W);
  showSteps(W, t.level);
}

// The details added one at a time, each a real run of the model. Shown after the scores, so it never
// holds up the case.
async function showSteps(w, level) {
  const box = $('#r-changes'), status = $('#r-steps-status'), list = $('#r-steps');
  if (w.photoOnly === w.probs) { box.hidden = true; return; }
  box.hidden = false;
  list.replaceChildren();
  status.hidden = false;
  status.textContent = 'Working this out';
  const probs = w.probs;
  if (!w.steps) {
    await frame();
    try {
      w.steps = await detailSteps(w.session, w.tensor, w.details, w.photoOnly, probs);
    } catch {
      w.steps = null;
    }
  }
  if (W !== w || w.probs !== probs) return;
  if (!w.steps || w.steps.length < 2) { box.hidden = true; return; }
  status.hidden = true;
  const short = { urgent: 'Urgent', review: 'Review', routine: 'Routine' };
  list.replaceChildren(...w.steps.map((s, i) => {
    const at = i === w.steps.length - 1 ? level : triage(s.probs).level;
    const fill = h('i', { class: 'fill' });
    fill.style.width = `${s.probs[0] * 100}%`;
    return h('li', {}, h('span', { text: s.label }), h('div', { class: 'track' }, fill, h('b', { class: 'cut' })),
      h('span', { class: 'v' }, `${pct(s.probs[0])} `, h('span', { class: `tag ${at}`, text: short[at] })));
  }));
}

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
      photo_quality_ok: q.ok, photo_quality_override: !q.ok && W.override,
      sharpness: q.metrics.sharpness, brightness: q.metrics.mean, contrast: q.metrics.contrast,
      nevio_melanoma: W.probs[0], nevio_benign: W.probs[1], nevio_other: W.probs[2], nevio_suggestion: t.level,
      photo_only_melanoma: W.photoOnly[0], photo_only_benign: W.photoOnly[1], photo_only_other: W.photoOnly[2], photo_only_suggestion: tp.level,
      clinician_first: W.first, clinician_final: W.final,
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
    if (settings && !settings.practiced) { settings = { ...settings, practiced: true }; await store.saveSettings(settings); }
  }
  $('#case-form').hidden = true;
  $('#saved').hidden = false;
  $('#saved-title').textContent = W.practice ? 'Practice finished' : 'Case saved';
  $('#saved-id').textContent = W.practice ? 'PRACTICE' : rec.case_id;
  $('#saved p').textContent = W.practice
    ? 'Nothing was saved. With your own photo, you get a case ID here and can come back to it.'
    : 'Keep this case ID if you want to add a result later.';
  $('#saved-new').textContent = !W.practice ? 'Next case' : settings ? 'Try your own photo' : 'Set up this device';
  $('#saved-done').hidden = !settings;
  $('#saved h2').focus();
}

// ---------------------------------------------------------------- one case
let openRecord = null;
async function openCase(id, stale = () => false) {
  const c = CASE_ID_RE.test(id) ? await store.getCase(id) : null;
  if (stale()) return;
  if (!c) { location.hash = '#/cases'; return; }
  openRecord = c;
  $('#h-case').textContent = c.case_id;
  const details = [
    Number.isFinite(c.age) ? `${c.age} years` : null, c.sex || null, label(SITES, c.body_site) || null,
    c.looks_like_mole && c.looks_like_mole !== 'unsure' ? `looks like a mole: ${c.looks_like_mole}` : null,
    Number.isFinite(c.diameter_mm) ? `${c.diameter_mm} mm` : null, c.skin_type ? `Fitzpatrick ${['', 'I', 'II', 'III', 'IV', 'V', 'VI'][c.skin_type]}` : null,
  ].filter(Boolean).join(', ') || 'None given';
  const rows = [
    ['Recorded', c.created ? new Date(c.created).toLocaleString() : c.year],
    ['Clinician', c.clinician || 'Not given'],
    ['Nevio', `${LEVEL_LABEL[c.nevio_suggestion]}: melanoma ${pct(c.nevio_melanoma)}, other skin cancer ${pct(c.nevio_other)}, benign ${pct(c.nevio_benign)}`],
    ['Photo alone', `${LEVEL_LABEL[c.photo_only_suggestion] || ''}: melanoma ${pct(c.photo_only_melanoma)}`],
    ['Decision before Nevio', LEVEL_LABEL[c.clinician_first]],
    ['Final decision', LEVEL_LABEL[c.clinician_final]],
    ['Details', details],
    ['Photo checks', c.photo_quality_ok ? 'Passed' : c.photo_quality_override ? 'Used despite a failed check' : 'Not recorded'],
  ];
  $('#case-facts').replaceChildren(...rows.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]));
  renderTimeline(c);
  $('#o-seen').value = c.derm_seen || 'pending';
  $('#o-urgency').value = c.derm_urgency || '';
  $('#o-diag').value = c.derm_diagnosis || '';
  $('#o-biopsy').value = c.biopsy || '';
  $('#o-status').textContent = '';
  $('#case-copy-status').textContent = '';
  $('#case-delete-yes').hidden = true;
  show('case');
}

async function saveOutcome(e) {
  e.preventDefault();
  if (!(await store.getCase(openRecord.case_id))) { $('#o-status').textContent = 'This case was removed in another window.'; return; }
  const c = { ...openRecord, derm_seen: $('#o-seen').value, derm_urgency: $('#o-urgency').value, derm_diagnosis: $('#o-diag').value, biopsy: $('#o-biopsy').value, updated: new Date().toISOString() };
  try { await store.putCase(c); } catch { $('#o-status').textContent = "The outcome wasn't saved. Free up some space, then try again."; return; }
  openRecord = c;
  renderTimeline(c);
  $('#o-status').textContent = truthOf(c) ? 'Outcome saved. This case now counts in the results.' : 'Saved. Add the biopsy result or the diagnosis when you have it.';
}

// The chart note on the clipboard, to paste into Epic or any record system. If the browser won't allow the
// clipboard, the note is shown selected, to copy by hand.
async function copyNote(c, status) {
  if (!c) return;
  const text = chartNote(c);
  status.replaceChildren();
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Copied. It's marked as a test: don't file it to a real patient's chart.";
  } catch {
    const box = h('textarea', { readonly: true, rows: '9', 'aria-label': 'Chart note' });
    box.value = text;
    status.append("Couldn't copy here. Copy the selected note yourself:", box);
    box.select();
  }
}

function renderTimeline(c) {
  const known = !!truthOf(c);
  const biopsied = c.biopsy && !['not_done', 'pending'].includes(c.biopsy);
  const item = (title, detail, pending = false) => h('li', { class: pending ? 'pending' : '' }, h('b', { text: title }), h('span', { text: detail }));
  $('#case-timeline').replaceChildren(
    item('Recorded', c.created ? new Date(c.created).toLocaleString() : c.year || ''),
    item(`Before Nevio: ${LEVEL_LABEL[c.clinician_first] || ''}`, "The clinician's own decision"),
    item(`Nevio: ${LEVEL_LABEL[c.nevio_suggestion] || ''}`, `Melanoma ${pct(c.nevio_melanoma)}`),
    item(`Final: ${LEVEL_LABEL[c.clinician_final] || ''}`, c.clinician_final === c.clinician_first ? 'Unchanged after Nevio' : 'Changed after Nevio'),
    c.derm_diagnosis || c.derm_urgency
      ? item(`Dermatologist: ${c.derm_diagnosis ? label(DIAGNOSES, c.derm_diagnosis) : LEVEL_LABEL[c.derm_urgency]}`, c.derm_diagnosis && c.derm_urgency ? LEVEL_LABEL[c.derm_urgency] : 'Recorded')
      : item('Dermatologist', 'Not recorded yet', true),
    biopsied ? item(`Biopsy: ${label(BIOPSY, c.biopsy)}`, known ? 'Counts in the results' : 'Recorded') : item('Biopsy', c.biopsy === 'not_done' ? 'Not done' : 'Not recorded yet', true),
  );
}

async function printNote(c, photo = null) {
  if (!c) return;
  $('#note-urgency').textContent = LEVEL_LABEL[c.clinician_final] || '';
  const facts = [
    ...(c.case_id === 'PRACTICE' ? [['Practice', 'A sample photo. Not a referral.']] : []),
    ['Case ID', c.case_id], ['Date', c.created ? new Date(c.created).toLocaleDateString() : ''], ['Site', c.site],
    ['Clinician', c.clinician || 'Not given'], ['Body site', label(SITES, c.body_site) || 'Not given'],
    ['Age and sex', [Number.isFinite(c.age) ? `${c.age} years` : '', c.sex || ''].filter(Boolean).join(', ') || 'Not given'],
    ['Nevio suggested', LEVEL_LABEL[c.nevio_suggestion]], ["Clinician's decision", LEVEL_LABEL[c.clinician_final]],
  ];
  $('#note-facts').replaceChildren(...facts.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]));
  $('#note-scores').textContent = `Nevio's scores: melanoma ${pct(c.nevio_melanoma)}, other skin cancer ${pct(c.nevio_other)}, benign ${pct(c.nevio_benign)}. An urgent referral is suggested at 27.8% melanoma or above.`;
  const img = $('#note-photo');
  img.hidden = !photo;
  if (photo) {
    img.src = photo;
    try { await img.decode(); } catch { img.hidden = true; }
  } else img.removeAttribute('src');
  document.body.classList.add('print-note');
  window.print();
}

// ---------------------------------------------------------------- results
async function loadFiles(e) {
  const err = $('#src-error');
  err.hidden = true;
  const problems = [];
  for (const f of e.target.files) {
    if (f.size > 20 * 1048576) { problems.push(`${f.name} is too large.`); continue; }
    const r = fromCsv(await f.text());
    if (r.error) problems.push(`${f.name}: ${r.error}`);
    else {
      extra = extra.filter(x => x.name !== f.name).concat({ name: f.name, cases: r.cases });
      if (r.skipped) problems.push(`${f.name}: ${r.skipped} row${r.skipped === 1 ? '' : 's'} didn't fit the format and were left out.`);
    }
  }
  e.target.value = '';
  if (problems.length) { err.textContent = problems.join(' '); err.hidden = false; }
  await renderResults();
}

async function renderResults() {
  const mine = await store.allCases();
  const cases = mergeCases(...extra.map(x => x.cases), mine); // this device's own records win over an older export of them
  const sites = new Set(cases.map(c => c.site));
  $('#src-line').textContent = extra.length
    ? `${cases.length} cases: this device's ${mine.length} and ${extra.length} export file${extra.length === 1 ? '' : 's'}, from ${sites.size} site${sites.size === 1 ? '' : 's'}.`
    : `${mine.length} case${mine.length === 1 ? '' : 's'} on this device. Add the sites' export files to see the whole pilot.`;
  $('#src-clear').hidden = !extra.length;
  const a = analyse(cases);
  const out = $('#res-body');
  if (!a.total) { out.replaceChildren(h('p', { class: 'm', text: 'No cases yet. Results appear here as cases and their outcomes are added.' })); return; }

  const sec = (title, ...kids) => h('section', { class: 'res-section' }, h('h2', { text: title }), ...kids);
  const big = (v, l) => h('div', {}, h('b', { text: v }), h('span', { text: l }));
  const table = (head, rows) => h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map(x => h('th', { scope: 'col', text: x })))), h('tbody', {}, rows.map(r => h('tr', {}, r.map((x, i) => h(i ? 'td' : 'th', i ? { text: x } : { scope: 'row', text: x })))))));
  const who = [['Nevio', 'nevio'], ['Clinicians, before Nevio', 'first'], ['Clinicians, final decision', 'final']];
  const kappa = k => (!k.n ? 'No dermatologist decisions yet' : k.kappa === null && k.n >= MIN_N ? `Not estimable: every decision was the same (${k.n} cases)` : k.n < MIN_N ? `${k.n} case${k.n === 1 ? '' : 's'} (too few to estimate)` : `${k.kappa.toFixed(2)} (${k.n} cases; exact match ${Math.round(k.agree * 100)}%)`);
  const ch = a.changes;

  out.replaceChildren(
    sec('Cases',
      h('div', { class: 'big' }, big(a.total, 'cases recorded'), big(a.known, 'with an outcome'), big(a.byBiopsy, 'confirmed by biopsy'), big(a.awaiting, 'waiting for an outcome')),
      h('p', { class: 'm', text: `With an outcome: ${a.classes.melanoma} melanoma, ${a.classes.other} other skin cancer, ${a.classes.benign} benign. ${a.byDerm} ${a.byDerm === 1 ? 'relies' : 'rely'} on the dermatologist's diagnosis, without a biopsy.` }),
    ),
    sec('Melanoma: refer urgently',
      h('p', { text: 'Sensitivity is the share of melanomas sent urgently. Specificity is the share of everything else not sent urgently. This is the pilot\'s main measure.' }),
      table(['', 'Sensitivity', 'Specificity'], who.map(([l, k]) => [l, describe(a.deciders[k].melanoma.sens), describe(a.deciders[k].melanoma.spec)])),
    ),
    sec('Any skin cancer: referred at all',
      h('p', { text: 'A referral, urgent or for review, for any skin cancer; benign spots left to routine follow-up.' }),
      table(['', 'Sensitivity', 'Specificity'], who.map(([l, k]) => [l, describe(a.deciders[k].cancer.sens), describe(a.deciders[k].cancer.spec)])),
    ),
    sec('Did Nevio change decisions?',
      h('p', { text: ch.withBoth ? `Clinicians changed ${ch.changed} of ${ch.withBoth} decision${ch.withBoth === 1 ? '' : 's'} after seeing Nevio's suggestion, ${ch.towardNevio} of them to match it.` : 'No decisions recorded yet.' }),
      ch.changed ? h('p', { text: `Of the changes with an outcome, ${ch.better} became right for what the spot turned out to be and ${ch.worse} became wrong.${ch.unknown ? ` ${ch.unknown} ${ch.unknown === 1 ? 'is' : 'are'} still waiting for an outcome.` : ''}` }) : null,
    ),
    sec('Agreement with dermatologists',
      h('p', { class: 'm', text: 'Weighted kappa against the dermatologist\'s view of how urgently each spot needed seeing: 1 is full agreement, 0 is what chance alone would give.' }),
      table(['', 'Weighted kappa'], who.map(([l, k]) => [l, kappa(a.agreement[k])])),
    ),
    sec('By skin type',
      h('p', { class: 'm', text: 'Public image collections have few photos of darker skin, so this is the table to watch.' }),
      table(['Fitzpatrick', 'Cases', 'With an outcome', 'Melanoma sensitivity', 'Any cancer sensitivity'], a.bySkin.map(g => [g.label, String(g.cases), String(g.n), describe(g.melanoma.sens), describe(g.cancer.sens)])),
    ),
    h('p', { class: 'm', text: `Each figure shows a 95% confidence interval once at least ${MIN_N} cases count toward it. Small pilots give wide intervals; read them before the headline number.` }),
  );
}

// ---------------------------------------------------------------- data
function renderData() {
  const s = settings;
  $('#d-facts').replaceChildren(...[
    ['Site', s.site], ['Device', s.device], ['Clinician code', s.clinician || 'Not given'],
    ['Set up', new Date(s.created).toLocaleDateString()], ['Last export', s.lastExport ? new Date(s.lastExport).toLocaleDateString() : 'Never'],
  ].flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]));
  $('#d-export-note').textContent = '';
  $('#d-status').textContent = '';
  $('#d-erase-yes').hidden = true;
}

function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');

async function exportStudy() {
  const cases = await store.allCases();
  download(`nevio-pilot-${settings.site}-${settings.device}-${stamp()}.csv`, 'text/csv', toCsv(cases.slice().reverse()));
  settings = { ...settings, lastExport: new Date().toISOString() };
  await store.saveSettings(settings);
  renderData();
  $('#d-export-note').textContent = `Exported ${cases.length} case${cases.length === 1 ? '' : 's'}. Send it to us only if you want to share your test results.`;
}

async function backup() {
  const cases = await store.allCases();
  const { site, device, clinician, seq, created } = settings;
  download(`nevio-pilot-backup-${site}-${device}-${stamp()}.json`, 'application/json', JSON.stringify({ format: 'nevio-pilot-backup', version: 1, saved: new Date().toISOString(), settings: { site, device, clinician, seq, created }, cases }, null, 1));
  $('#d-status').textContent = `Backed up ${cases.length} case${cases.length === 1 ? '' : 's'}. Keep the file at the clinic.`;
}

async function restoreBackup(e) {
  const f = e.target.files[0];
  e.target.value = '';
  const status = $('#d-status');
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || data.format !== 'nevio-pilot-backup' || !Array.isArray(data.cases)) throw new Error("This isn't a Nevio pilot backup.");
    const ok = data.cases.map(fromBackup).filter(Boolean);
    // restoring onto a fresh device (say, after it was erased): carry on as the backed-up device
    const s = data.settings || {};
    const mine = (await store.allCases()).filter(c => c.device === settings.device);
    if (!mine.length && s.site === settings.site && /^[A-Z]{2}$/.test(s.device || '')) {
      settings = { ...settings, device: s.device, seq: Number.isInteger(s.seq) && s.seq >= 0 && s.seq < 100000 ? s.seq : 0 };
      await store.saveSettings(settings);
    }
    const added = await store.restore(ok, null);
    settings = await store.getSettings();
    status.textContent = `Restored ${added} case${added === 1 ? '' : 's'}${ok.length < data.cases.length ? `; ${data.cases.length - ok.length} didn't fit the format` : ''}.`;
  } catch (err) {
    status.textContent = err instanceof SyntaxError ? "This file can't be read as a backup." : err.message;
  }
}
