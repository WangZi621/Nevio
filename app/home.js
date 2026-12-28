// Home: what to do next, the dermatoscope, and whether this device is ready to work offline.
import { DESKTOP, MODEL_URL, RUNTIME } from './config.js';
import { $, h, daysAgo } from './ui.js';
import { settings } from './state.js';
import { cameraSupported, cameras, likelyScope } from './camera.js';
import { dayText, LEVEL_LABEL, localDay, recheckOf } from './records.js';
import { truthOf } from './stats.js';
import * as store from './store.js';

export async function renderHome() {
  const all = await store.allCases();
  // Rechecks that are due come first, then the cases that have waited longest.
  const today = localDay(new Date()), soon = localDay(new Date(Date.now() + 7 * 864e5));
  const due = c => (recheckOf(c) && recheckOf(c) <= soon ? recheckOf(c) : '9');
  const waiting = all.filter(c => !truthOf(c)).sort((a, b) => due(a).localeCompare(due(b)) || String(a.created).localeCompare(String(b.created)));
  $('#h-waiting').replaceChildren(...waiting.slice(0, 6).map(c => h('li', {},
    h('a', { href: `#/case/${c.case_id}`, text: c.case_id }),
    h('span', { class: `tag ${c.clinician_final}`, text: LEVEL_LABEL[c.clinician_final] || '' }),
    recheckOf(c) ? h('span', { class: recheckOf(c) <= today ? 'age due' : 'age', text: recheckOf(c) < today ? `Recheck was due ${dayText(recheckOf(c))}` : recheckOf(c) === today ? 'Recheck today' : `Recheck by ${dayText(recheckOf(c))}` })
      : h('span', { class: 'age', text: c.created ? daysAgo(c.created) : c.year || '' }),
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

export async function cameraStatus() {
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

export async function showReady() {
  const line = $('#ready');
  if (!line) return;
  if (DESKTOP) { line.textContent = 'Ready to work without internet. Cases are stored on this computer only.'; return; }
  let cached = false;
  try { cached = !!window.caches && (await Promise.all([MODEL_URL, ...RUNTIME].map(u => caches.match(u)))).every(Boolean); } catch { /* no cache access */ }
  line.textContent = cached
    ? 'Ready to work without internet. Cases are stored on this device only.'
    : 'Getting ready to work without internet: the model downloads once (about 35 MB). Stay online for the first case.';
}

// ---- installing the web version
let installPrompt = null;
export function wireInstall(onScreen) {
  const refresh = () => showInstall(onScreen());
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; refresh(); });
  window.addEventListener('appinstalled', () => { installPrompt = null; refresh(); });
  $('#install-btn').addEventListener('click', async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; refresh(); });
}

export function showInstall(name) {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const box = $('#install');
  // offered on the first screens only, so it never sits on top of a case
  box.hidden = DESKTOP || standalone || !['setup', 'home'].includes(name);
  if (box.hidden) return;
  $('#install-btn').hidden = !installPrompt;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const safari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(ua);
  $('#install-hint').textContent = installPrompt ? '' : ios
    ? 'Tap Share, then Add to Home Screen.'
    : safari ? 'In Safari, choose File, then Add to Dock.' : 'In Chrome or Edge, choose Install in the address bar or the browser menu.';
}
