// Is Nevio working: this device's cases, plus any sites' export files loaded here.
import { $, h } from './ui.js';
import { fromCsv, mergeCases } from './records.js';
import { analyse, describe, MIN_N } from './stats.js';
import * as store from './store.js';

let extra = []; // export files loaded here: [{ name, cases }]
export const forgetFiles = () => { extra = []; };
export function wireResults() {
  $('#src-files').addEventListener('change', loadFiles);
  $('#src-clear').addEventListener('click', async () => { forgetFiles(); $('#src-error').hidden = true; await renderResults(); });
  $('#res-print').addEventListener('click', () => window.print());
}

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

export async function renderResults() {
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
    sec('With and without a dermatoscope',
      h('p', { class: 'm', text: 'Nevio is built for dermatoscope photos, so photos taken without one are counted apart.' }),
      table(['Photo', 'Cases', 'With an outcome', 'Melanoma sensitivity', 'Any cancer sensitivity', 'Any cancer specificity'], a.byPhoto.map(g => [g.label, String(g.cases), String(g.n), describe(g.melanoma.sens), describe(g.cancer.sens), describe(g.cancer.spec)])),
    ),
    h('p', { class: 'm', text: `Each figure shows a 95% confidence interval once at least ${MIN_N} cases count toward it. Small pilots give wide intervals; read them before the headline number.` }),
  );
}
