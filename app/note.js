// The printed summary, the patient's page, and the note for the chart.
import { $, h, facts, pct, label } from './ui.js';
import { chartNote, dayText, historyText, LEVEL_LABEL, nextText, NOT_CLEAR, PHOTO_SOURCES, recheckOf, SITES } from './records.js';

// The chart note on the clipboard, to paste into Epic or any record system. If the browser won't allow the
// clipboard, the note is shown selected, to copy by hand.
export async function copyNote(c, status) {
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

export async function printNote(c, photo = null) {
  if (!c) return;
  $('#note-urgency').textContent = LEVEL_LABEL[c.clinician_final] || '';
  const rows = [
    ...(c.case_id === 'PRACTICE' ? [['Practice', 'A sample photo. Not a referral.']] : []),
    ['Case ID', c.case_id], ['Date', c.created ? new Date(c.created).toLocaleDateString() : ''], ['Site', c.site],
    ['Clinician', c.clinician || 'Not given'], ['Body site', label(SITES, c.body_site) || 'Not given'],
    ['Photo', label(PHOTO_SOURCES, c.photo_source) || 'Not recorded'],
    ['Age and sex', [Number.isFinite(c.age) ? `${c.age} years` : '', c.sex || ''].filter(Boolean).join(', ') || 'Not given'],
    ['Nevio suggested', LEVEL_LABEL[c.nevio_suggestion]], ["Clinician's decision", LEVEL_LABEL[c.clinician_final]],
    ...(c.next_step ? [['Next step', nextText(c)]] : []),
    ...(historyText(c) ? [["Clinician's notes", `${historyText(c)}. Not used in the score.`]] : []),
  ];
  $('#note-facts').replaceChildren(...facts(rows));
  $('#note-scores').textContent = `Nevio's scores: melanoma ${pct(c.nevio_melanoma)}, other skin cancer ${pct(c.nevio_other)}, benign ${pct(c.nevio_benign)}. An urgent referral is suggested at 27.8% melanoma or above.${c.nevio_suggestion === 'routine' ? ` ${NOT_CLEAR}` : ''}${c.skin_type >= 5 ? ' Nevio has very little data on skin types V and VI, so these scores are less reliable.' : ''}`;
  const img = $('#note-photo');
  img.hidden = !photo;
  if (photo) {
    img.src = photo;
    try { await img.decode(); } catch { img.hidden = true; }
  } else img.removeAttribute('src');
  document.body.classList.add('print-note');
  window.print();
}

// The page for the patient. The recheck date and the case ID are filled in when there is a case; the rest is blank
// lines to write on.
export function printPatientPage(c = null) {
  const day = c ? dayText(recheckOf(c)) : '';
  $('#ho-date').textContent = day;
  $('#ho-date').classList.toggle('filled', !!day);
  $('#ho-case').textContent = c && c.case_id !== 'PRACTICE' ? `Case ${c.case_id}. ` : '';
  document.body.classList.add('print-handout');
  window.print();
}
