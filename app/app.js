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
//   Feedback    the same questions for every clinician, as an email they send themselves
//   Photo test  do clinicians choose better after seeing Nevio's answer? (a trial run until an IRB approves it)
//
// This file starts the app and moves between screens; each screen has its own file (home, new-case, cases,
// results, data). engine.js scores in the background, network.js and insight.js draw what it did.
import { APP_VERSION, DESKTOP, MODEL_NAME, PHOTO_TEST } from './config.js';
import { $, $$, screen } from './ui.js';
import { settings, changeSettings, loadSettings } from './state.js';
import { SITE_RE } from './records.js';
import { cameraStatus, renderHome, showInstall, showReady, wireInstall } from './home.js';
import { caseAddress, caseOpen, mayLeave, practiced, startCase, unsaved, wireCase } from './new-case.js';
import { openCase, renderCases, wireCases } from './cases.js';
import { renderResults, wireResults } from './results.js';
import { renderData, wireData } from './data.js';
import { startCheck } from './scope.js';
import { renderPhotoTest, wirePhotoTest } from './photo-test.js';
import { renderFeedback, wireFeedback } from './feedback.js';
import { DARK_SKIN } from './explain.js';
import { printPatientPage } from './note.js';
import * as store from './store.js';

let view = ''; // the screen showing
screen.show = show;

// ---------------------------------------------------------------- start
boot();
async function boot() {
  document.documentElement.classList.toggle('desktop', DESKTOP);
  if ('serviceWorker' in navigator && !DESKTOP) {
    // updateViaCache 'none': the browser always asks the server for a newer sw.js, never its own HTTP cache.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('/app/sw.js', { scope: '/app/', updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
    // When a new version takes over, reload once so its files are in use, unless a case is being entered.
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded || (view === 'new' && caseOpen())) return; // never over a case or its saved screen
      reloaded = true; location.reload();
    });
    navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'cached') showReady(); });
  }
  try {
    await loadSettings();
  } catch {
    $('#booting').textContent = DESKTOP ? "Nevio can't open its saved cases on this computer. Write to hello@nevio.systems before reinstalling: don't delete anything yet."
      : "This browser won't let Nevio store cases (private browsing can do this). Open it in a normal window.";
    return;
  }
  $('#booting').hidden = true;
  wire();
  route();
}

// ---------------------------------------------------------------- screens
const TITLES = { setup: 'Set up', home: 'Home', scope: 'Dermatoscope', cases: 'Cases', new: 'New case', case: 'Case', results: 'Results', data: 'Data', help: 'Help', feedback: 'Feedback', 'photo-test': 'Photo test' };
let skipReset = false;

let turn = 0; // the latest screen change
async function route() {
  const mine = ++turn, stale = () => mine !== turn; // an earlier change still reading storage must not draw over it
  const [name = '', arg = ''] = location.hash.replace(/^#\/?/, '').split('/');
  if (view === 'new' && unsaved() && name !== caseAddress() && !mayLeave()) { skipReset = true; location.hash = `#/${caseAddress()}`; return; }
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
    case 'feedback': renderFeedback(); return show('feedback');
    case 'photo-test': await renderPhotoTest(arg); if (!stale()) show('photo-test'); return;
    case 'scope': show('scope'); return startCheck();
    case 'cases': await renderCases(); if (!stale()) show('cases'); return;
    default: await renderHome(); if (!stale()) show('home');
  }
}

function show(name) {
  view = name;
  for (const v of $$('.view')) v.hidden = v.id !== `v-${name}`;
  const nav = $('#nav');
  nav.hidden = !settings;
  for (const a of $$('a', nav)) {
    const on = a.dataset.nav === name || (name === 'case' && a.dataset.nav === 'cases') || ((name === 'scope' || name === 'feedback') && a.dataset.nav === 'home') || (name === 'photo-test' && a.dataset.nav === (PHOTO_TEST.open ? 'home' : 'help'));
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const chip = $('#site-chip');
  chip.hidden = !settings;
  if (settings) chip.textContent = `Site ${settings.site}${settings.clinician ? `, ${settings.clinician}` : ''}`;
  document.title = `${TITLES[name] || 'Nevio'} | Nevio pilot`;
  showInstall(name);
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
  window.addEventListener('beforeunload', e => { if (unsaved()) { e.preventDefault(); e.returnValue = ''; } });

  $('#setup-form').addEventListener('submit', async e => {
    e.preventDefault();
    const site = $('#s-site').value.trim().toUpperCase();
    const clinician = $('#s-clin').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const err = $('#setup-error');
    const fail = (msg, focus) => { err.textContent = msg; err.hidden = false; focus.focus(); };
    if (!SITE_RE.test(site)) return fail('Enter your site code, like S07. It was shown when you sent the pilot request. Lost it? Write to hello@nevio.systems.', $('#s-site'));
    if (!$('#s-understand').checked) return fail('Check the box to continue.', $('#s-understand'));
    err.hidden = true;
    const old = settings || {};
    try {
      await changeSettings({ site, clinician, device: old.device || deviceTag(), seq: old.seq || 0, created: old.created || new Date().toISOString(), understood: true, practiced: old.practiced || practiced, scopeChecked: !!old.scopeChecked });
    } catch { return fail("This device couldn't save the setup. Free up some space, then try again.", $('#s-site')); }
    store.persist();
    location.hash = '#/home';
    route();
  });

  wireCase({ onCameras: () => { if (view === 'home') cameraStatus(); } });
  wireCases();
  wireResults();
  wirePhotoTest();
  wireFeedback();
  $('#help-skin').textContent = DARK_SKIN;
  $('#help-patient').addEventListener('click', () => printPatientPage());
  wireData(() => { location.hash = '#/setup'; route(); });
  wireInstall(() => view);
  if (window.nevioDesktop && window.nevioDesktop.signOut) {
    $('#signout').hidden = false;
    $('#signout').addEventListener('click', () => window.nevioDesktop.signOut());
  }
  window.addEventListener('afterprint', () => document.body.classList.remove('print-note', 'print-handout'));
}

function deviceTag() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const b = crypto.getRandomValues(new Uint8Array(2));
  return letters[b[0] % letters.length] + letters[b[1] % letters.length];
}
