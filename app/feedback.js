// The feedback form: the same questions for every clinician who tries Nevio (pilot-kit/feedback-form.md is the
// same list for a call or on paper). Nothing is sent from here and nothing is stored: the answers become an email
// the clinician sends, or text they copy. Change a question here and there together, and raise FORM.
import { APP_VERSION } from './config.js';
import { $, $$, h } from './ui.js';
import { settings } from './state.js';
import { ROLES, FIELDS, YEARS, SCOPE_USE } from './photo-stats.js';

export const FORM = 1;
const five = (low, high) => [['1', `1, ${low}`], ['2', '2'], ['3', '3'], ['4', '4'], ['5', `5, ${high}`]];
export const QUESTIONS = [
  ['role', 'Your role', ROLES],
  ['field', 'Your field', FIELDS],
  ['years', 'Years in practice', YEARS],
  ['scope', 'How often you use a dermatoscope', SCOPE_USE],
  ['easy', 'How easy was it to use?', five('very hard', 'very easy')],
  ['trust', 'How much did you trust the result?', five('not at all', 'fully')],
  ['use', 'Would you use it in your clinic?', [['yes', 'Yes'], ['maybe', 'Maybe'], ['no', 'No']]],
];
export const MISSING = "What's missing, or what would you change?";
const TO = 'hello@nevio.systems', LINK_LIMIT = 1900; // longer links are cut off by some mail programs

export function feedbackText(answers, { site = '', version = APP_VERSION } = {}) {
  const line = ([k, q, list]) => `${q} ${(list.find(([v]) => v === answers[k]) || [, 'No answer'])[1]}`;
  return [`Nevio feedback, form ${FORM}`, ...QUESTIONS.map(q => line([q[0], /\?$/.test(q[1]) ? q[1] : `${q[1]}:`, q[2]])),
    `${MISSING} ${answers.missing || 'No answer'}`, `Site ${site || 'not set'}, app ${version}`].join('\n');
}
export function feedbackLink(text) {
  const link = body => `mailto:${TO}?subject=${encodeURIComponent('Nevio feedback')}&body=${encodeURIComponent(body)}`;
  return link(text).length <= LINK_LIMIT ? link(text) : link('Paste your answers here: choose Copy my answers in Nevio first.');
}

export function wireFeedback() {
  for (const [k, q, list] of QUESTIONS) {
    const scale = list.length === 5 && k !== 'role' && k !== 'field';
    $('#fb-questions').append(scale || k === 'use'
      ? h('fieldset', { class: 'fb-set' }, h('legend', { text: q }), h('div', { class: `fb-row n${list.length}` }, list.map(([v, l]) => h('label', { class: 'scale-cell' }, h('input', { type: 'radio', name: `fb-${k}`, value: v }), h('span', { text: l })))))
      : h('label', { class: 'field' }, h('span', { text: q }), h('select', { id: `fb-${k}` }, h('option', { value: '', text: 'Choose' }), list.map(([v, l]) => h('option', { value: v, text: l })))));
  }
  const answers = () => ({ ...Object.fromEntries(QUESTIONS.map(([k]) => [k, ($(`#fb-${k}`) || $(`input[name="fb-${k}"]:checked`) || {}).value || ''])), missing: $('#fb-missing').value.trim().replace(/\s+/g, ' ').slice(0, 600) });
  const ready = () => {
    const a = answers(), left = QUESTIONS.find(([k]) => !a[k]), e = $('#fb-error');
    e.textContent = left ? `Answer "${left[1]}" first.` : '';
    e.hidden = !left;
    return left ? null : feedbackText(a, { site: settings && settings.site });
  };
  $('#fb-form').addEventListener('submit', e => {
    e.preventDefault();
    const text = ready();
    if (!text) return;
    const a = h('a', { href: feedbackLink(text) });
    document.body.append(a); a.click(); a.remove();
    $('#fb-status').replaceChildren(`Your email program should open with your answers. If it didn't, copy them and email ${TO}.`);
  });
  $('#fb-copy').addEventListener('click', async () => {
    const text = ready(), status = $('#fb-status');
    if (!text) return;
    try { await navigator.clipboard.writeText(text); status.replaceChildren(`Copied. Paste it into an email to ${TO}.`); }
    catch { const box = h('textarea', { readonly: true, rows: '11', 'aria-label': 'Your answers' }); box.value = text; status.replaceChildren(`Couldn't copy here. Copy this into an email to ${TO}:`, box); box.select(); }
  });
}
export function renderFeedback() { $('#fb-status').replaceChildren(); $('#fb-error').hidden = true; }
