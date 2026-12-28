// The cases on this device, and one case: its timeline, and what the lesion turned out to be.
import { $, $$, h, facts, pct, label, download, screen } from './ui.js';
import { copyNote, printNote, printPatientPage } from './note.js';
import { DAY_RE, dayText, fhirBundle, historyText, NEXT_STEPS, nextText, recheckOf, skinLeftOut, BIOPSY, CASE_ID_RE, DERM_SEEN, DIAGNOSES, LEVEL_LABEL, PHOTO_SOURCES, SITES } from './records.js';
import { truthOf } from './stats.js';
import * as store from './store.js';

let openRecord = null;
export function wireCases() {
  for (const [id, list, keepFirst] of [['#o-next', NEXT_STEPS, true], ['#o-seen', DERM_SEEN], ['#o-diag', DIAGNOSES, true], ['#o-biopsy', BIOPSY, true]]) {
    if (!keepFirst) $(id).replaceChildren();
    for (const [v, l] of list) $(id).append(h('option', { value: v, text: l }));
  }
  for (const b of $$('.filters .chip')) b.addEventListener('click', () => {
    for (const x of $$('.filters .chip')) x.setAttribute('aria-pressed', String(x === b));
    renderCases();
  });
  $('#outcome-form').addEventListener('submit', saveOutcome);
  $('#o-next').addEventListener('change', () => { $('#o-recheck-row').hidden = $('#o-next').value !== 'watch'; });
  $('#case-patient').addEventListener('click', () => printPatientPage(openRecord));
  $('#case-print').addEventListener('click', () => printNote(openRecord));
  $('#case-copy').addEventListener('click', () => copyNote(openRecord, $('#case-copy-status')));
  $('#case-fhir').addEventListener('click', () => download(`nevio-${openRecord.case_id}-fhir.json`, 'application/fhir+json', JSON.stringify(fhirBundle(openRecord), null, 2)));
  $('#case-delete').addEventListener('click', () => { $('#case-delete-yes').hidden = false; $('#case-delete-yes').focus(); });
  $('#case-delete-yes').addEventListener('click', async () => { await store.deleteCase(openRecord.case_id); location.hash = '#/cases'; });
}

export async function renderCases() {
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
    h('td', { role: 'cell', 'data-label': 'Outcome', ...(done(c) ? { text: outcomeText(c) } : { class: 'pending', text: recheckOf(c) ? `Recheck by ${dayText(recheckOf(c))}` : 'Needs an outcome' }) }),
  )));
  $('#cases-table').hidden = !list.length;
  $('#cases-empty').hidden = all.length > 0;
}

function outcomeText(c) {
  if (c.biopsy && !['not_done', 'pending'].includes(c.biopsy)) return `Biopsy: ${label(BIOPSY, c.biopsy).toLowerCase()}`;
  if (c.derm_diagnosis) return `Dermatologist: ${label(DIAGNOSES, c.derm_diagnosis).toLowerCase()}`;
  return '';
}

export async function openCase(id, stale = () => false) {
  const c = CASE_ID_RE.test(id) ? await store.getCase(id) : null;
  if (stale()) return;
  if (!c) { location.hash = '#/cases'; return; }
  openRecord = c;
  $('#h-case').textContent = c.case_id;
  const details = [
    Number.isFinite(c.age) ? `${c.age} years` : null, c.sex || null, label(SITES, c.body_site) || null,
    c.looks_like_mole && c.looks_like_mole !== 'unsure' ? `looks like a mole: ${c.looks_like_mole}` : null,
    Number.isFinite(c.diameter_mm) ? `${c.diameter_mm} mm` : null, c.skin_type && !skinLeftOut(c) ? `Fitzpatrick ${['', 'I', 'II', 'III', 'IV', 'V', 'VI'][c.skin_type]}` : null,
  ].filter(Boolean).join(', ') || 'None given';
  const rows = [
    ['Recorded', c.created ? new Date(c.created).toLocaleString() : c.year],
    ['Clinician', c.clinician || 'Not given'],
    ['Nevio', `${LEVEL_LABEL[c.nevio_suggestion]}: melanoma ${pct(c.nevio_melanoma)}, other skin cancer ${pct(c.nevio_other)}, benign ${pct(c.nevio_benign)}`],
    ['Photo alone', `${LEVEL_LABEL[c.photo_only_suggestion] || ''}: melanoma ${pct(c.photo_only_melanoma)}`],
    ['Decision before Nevio', LEVEL_LABEL[c.clinician_first]],
    ['Final decision', LEVEL_LABEL[c.clinician_final]],
    ['Next step', nextText(c) || 'Not recorded'],
    ['Details', details],
    ...(historyText(c) ? [['Your notes', `${historyText(c)}. Not used in the score.`]] : []),
    ['Photo', label(PHOTO_SOURCES, c.photo_source) || 'Not recorded'],
    ['Photo checks', c.photo_quality_ok ? 'Passed' : c.photo_quality_override ? 'Used despite a failed check' : 'Not recorded'],
  ];
  $('#case-facts').replaceChildren(...facts(rows));
  renderTimeline(c);
  $('#o-next').value = c.next_step || '';
  $('#o-recheck').value = recheckOf(c);
  $('#o-recheck-row').hidden = c.next_step !== 'watch';
  $('#o-seen').value = c.derm_seen || 'pending';
  $('#o-urgency').value = c.derm_urgency || '';
  $('#o-diag').value = c.derm_diagnosis || '';
  $('#o-biopsy').value = c.biopsy || '';
  $('#o-status').textContent = '';
  $('#case-copy-status').textContent = '';
  $('#case-delete-yes').hidden = true;
  screen.show('case');
}

async function saveOutcome(e) {
  e.preventDefault();
  if (!(await store.getCase(openRecord.case_id))) { $('#o-status').textContent = 'This case was removed in another window.'; return; }
  const next = $('#o-next').value, day = $('#o-recheck').value;
  if (next === 'watch' && !DAY_RE.test(day)) { $('#o-status').textContent = 'Set the date to recheck it by.'; $('#o-recheck').focus(); return; }
  const c = { ...openRecord, next_step: next, recheck: next === 'watch' ? day : '', derm_seen: $('#o-seen').value, derm_urgency: $('#o-urgency').value, derm_diagnosis: $('#o-diag').value, biopsy: $('#o-biopsy').value, updated: new Date().toISOString() };
  try { await store.putCase(c); } catch { $('#o-status').textContent = "This wasn't saved. Free up some space, then try again."; return; }
  openRecord = c;
  renderTimeline(c);
  $('#o-status').textContent = truthOf(c) ? 'Saved. This case now counts in the results.' : 'Saved. Add the biopsy result or the diagnosis when you have it.';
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
    ...(c.next_step ? [item(`Next step: ${label(NEXT_STEPS, c.next_step)}`, recheckOf(c) ? `Recheck by ${dayText(recheckOf(c))}` : 'Recorded', !!recheckOf(c) && !known)] : []),
    c.derm_diagnosis || c.derm_urgency
      ? item(`Dermatologist: ${c.derm_diagnosis ? label(DIAGNOSES, c.derm_diagnosis) : LEVEL_LABEL[c.derm_urgency]}`, c.derm_diagnosis && c.derm_urgency ? LEVEL_LABEL[c.derm_urgency] : 'Recorded')
      : item('Dermatologist', 'Not recorded yet', true),
    biopsied ? item(`Biopsy: ${label(BIOPSY, c.biopsy)}`, known ? 'Counts in the results' : 'Recorded') : item('Biopsy', c.biopsy === 'not_done' ? 'Not done' : 'Not recorded yet', true),
  );
}
