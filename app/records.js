// Case records for the Nevio pilot: what a case holds, and the study export.
//
// A case never holds a name, a date of birth, a record number or a photo. The export is de-identified
// the HIPAA Safe Harbor way: the only date is the year, and an age of 90 or more is written "90+".
// The clinic keeps its own link from case ID to patient, in the patient's record.

export const LEVELS = ['routine', 'review', 'urgent'];
export const LEVEL_LABEL = { urgent: 'Refer urgently', review: 'Refer for review', routine: 'Routine follow-up' };
export const SITES = [
  ['head/neck', 'Head or neck'], ['anterior torso', 'Chest or abdomen'], ['lateral torso', 'Side of torso'],
  ['posterior torso', 'Back'], ['upper extremity', 'Arm'], ['lower extremity', 'Leg'],
  ['palms/soles', 'Palm or sole'], ['oral/genital', 'Mouth or genitals'],
];
export const PHOTO_SOURCES = [['dermatoscope', 'Through a dermatoscope'], ['camera', 'Without a dermatoscope']];
export const DIAGNOSES = [['melanoma', 'Melanoma'], ['other', 'Other skin cancer'], ['benign', 'Benign'], ['unsure', 'Unsure']];
export const BIOPSY = [
  ['not_done', 'Not done'], ['pending', 'Waiting for the result'], ['melanoma', 'Melanoma'],
  ['bcc', 'Basal cell carcinoma'], ['scc', 'Squamous cell carcinoma'], ['other_cancer', 'Other skin cancer'], ['benign', 'Benign'],
];
// What the clinician does next. Beside the final decision, never instead of it: Nevio still has three results.
export const NEXT_STEPS = [['biopsy', 'Biopsy here'], ['call', 'Call dermatology now'], ['watch', 'Watch it']];
// Questions the model was never trained on. Kept as notes for the clinician; they don't touch the scores.
export const HISTORY = [['family_history', 'Family history of melanoma'], ['sun_exposure', 'Lots of sun exposure'], ['cream', 'Cream on the spot']];
export const DERM_SEEN = [['pending', 'Not yet'], ['yes', 'Yes'], ['no', 'No, and not planned']];

// The study export, in this order. data-dictionary.md in the pilot kit describes each column.
export const COLUMNS = [
  'case_id', 'site', 'device', 'clinician', 'year', 'model',
  'age', 'sex', 'body_site', 'looks_like_mole', 'diameter_mm', 'skin_type',
  'family_history', 'sun_exposure', 'cream',
  'photo_source', 'photo_quality_ok', 'photo_quality_override', 'sharpness', 'brightness', 'contrast',
  'nevio_melanoma', 'nevio_other', 'nevio_benign', 'nevio_suggestion',
  'photo_only_melanoma', 'photo_only_other', 'photo_only_benign', 'photo_only_suggestion',
  'clinician_first', 'clinician_final', 'next_step',
  'derm_seen', 'derm_urgency', 'derm_diagnosis', 'biopsy',
];

const ENUMS = {
  sex: ['', 'female', 'male'],
  body_site: ['', ...SITES.map(([v]) => v)],
  looks_like_mole: ['', 'yes', 'no', 'unsure'],
  nevio_suggestion: LEVELS, photo_only_suggestion: ['', ...LEVELS],
  clinician_first: LEVELS, clinician_final: LEVELS,
  next_step: ['', ...NEXT_STEPS.map(([v]) => v)],
  family_history: ['', 'yes', 'no'], sun_exposure: ['', 'yes', 'no'], cream: ['', 'yes', 'no'],
  derm_seen: ['', ...DERM_SEEN.map(([v]) => v)],
  derm_urgency: ['', ...LEVELS],
  derm_diagnosis: ['', ...DIAGNOSES.map(([v]) => v)],
  biopsy: ['', ...BIOPSY.map(([v]) => v)],
  photo_source: ['', ...PHOTO_SOURCES.map(([v]) => v)],
  photo_quality_ok: ['', '0', '1'], photo_quality_override: ['', '0', '1'],
};
const NUMBERS = ['diameter_mm', 'sharpness', 'brightness', 'contrast', 'nevio_melanoma', 'nevio_other', 'nevio_benign', 'photo_only_melanoma', 'photo_only_other', 'photo_only_benign'];
export const CASE_ID_RE = /^S\d{2,3}-[A-Z]{2}-\d{4,6}$/;
export const SITE_RE = /^S\d{2,3}$/;

export const caseId = (site, device, seq) => `${site}-${device}-${String(seq).padStart(4, '0')}`;

// ---------------------------------------------------------------- for hospital records (Epic and others)
const labelOf = (list, v) => (list.find(([k]) => k === v) || [, ''])[1];
// The recheck date is a calendar day ("2027-03-28"), kept on the device and never exported.
export const DAY_RE = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const dayText = (day, locale) => { if (!DAY_RE.test(day || '')) return ''; const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' }); };
export const localDay = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
export const recheckOf = c => (c.next_step === 'watch' && DAY_RE.test(c.recheck || '') ? c.recheck : '');
export const nextText = (c, locale) => [labelOf(NEXT_STEPS, c.next_step), recheckOf(c) ? `recheck by ${dayText(c.recheck, locale)}` : ''].filter(Boolean).join(', ');
// Since this version, skin types V and VI are a note and not part of the score (SKIN_SCORED in nevio-model.js).
export const skinLeftOut = c => c.skin_type >= 5 && String(c.app || '') >= '2026-12-28';
/** "Skin type: V; Family history of melanoma: yes", or an empty string when there is nothing to note. */
export const historyText = c => (skinLeftOut(c) ? [`Skin type: ${c.skin_type === 5 ? 'V' : 'VI'}`] : []).concat(HISTORY.filter(([k]) => c[k]).map(([k, l]) => `${l}: ${c[k]}`)).join('; ');
// A low result must never read as an all-clear, wherever it is copied, printed, or saved.
export const NOT_CLEAR = 'This result does not rule out cancer. Nevio can miss one.';
const percent = v => (Number.isFinite(v) ? Math.round(v * 100) : null);

// Plain text to paste into a chart note. While clinics are only trying the app, it says TEST first.
export function chartNote(c) {
  const who = [Number.isFinite(c.age) ? `${c.age} years` : '', c.sex || ''].filter(Boolean).join(', ');
  return [
    'NEVIO SKIN LESION SCORE: TEST ONLY, NOT FOR PATIENT CARE',
    `Case ID: ${c.case_id}`,
    c.created ? `Date: ${new Date(c.created).toLocaleDateString('en-US')}` : null,
    `Lesion site: ${labelOf(SITES, c.body_site) || 'Not given'}`,
    `Age and sex: ${who || 'Not given'}`,
    c.photo_source ? `Photo: ${labelOf(PHOTO_SOURCES, c.photo_source).toLowerCase()}${c.photo_source === 'camera' ? '. Nevio is built for dermatoscope photos, so these scores are less reliable' : ''}` : null,
    `Nevio suggested: ${LEVEL_LABEL[c.nevio_suggestion] || ''}`,
    `Scores: melanoma ${percent(c.nevio_melanoma)}%, other skin cancer ${percent(c.nevio_other)}%, benign ${percent(c.nevio_benign)}% (an urgent referral is suggested at 27.8% melanoma or above)`,
    c.nevio_suggestion === 'routine' ? NOT_CLEAR : null,
    c.skin_type >= 5 ? 'Skin type V or VI: Nevio has very little data on darker skin, so these scores are less reliable' : null,
    `Clinician's decision: ${LEVEL_LABEL[c.clinician_final] || ''}`,
    c.next_step ? `Next step: ${nextText(c, 'en-US')}` : null,
    historyText(c) ? `Clinician's notes, not used in the score: ${historyText(c)}` : null,
    'Investigational research tool. Not cleared or approved by the FDA. Does not diagnose.',
  ].filter(Boolean).join('\n');
}

// The same as FHIR R4, the format Epic and other hospital systems exchange, for their IT teams. No patient
// identity: the app never has it. Marked as test data (HTEST) and preliminary.
const HTEST = { security: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ActReason', code: 'HTEST', display: 'test health data' }] };
const utf8Base64 = text => btoa(Array.from(new TextEncoder().encode(text), b => String.fromCharCode(b)).join(''));
export function fhirBundle(c, newId = () => crypto.randomUUID()) {
  const when = c.updated || c.created || undefined;
  const site = labelOf(SITES, c.body_site);
  const identifier = [{ system: 'https://nevio.systems/case-id', value: c.case_id }];
  const entry = resource => ({ fullUrl: `urn:uuid:${resource.id}`, resource });
  const scores = [['Melanoma', c.nevio_melanoma], ['Other skin cancer', c.nevio_other], ['Benign', c.nevio_benign]].map(([name, v]) => ({
    resourceType: 'Observation', id: newId(), meta: HTEST, status: 'preliminary',
    code: { text: `Nevio ${name.toLowerCase()} score (investigational)` },
    ...(c.created ? { effectiveDateTime: c.created } : {}),
    valueQuantity: { value: percent(v), unit: '%', system: 'http://unitsofmeasure.org', code: '%' },
    ...(site ? { bodySite: { text: site } } : {}),
  }));
  const report = {
    resourceType: 'DiagnosticReport', id: newId(), meta: HTEST, identifier, status: 'preliminary',
    code: { text: 'Nevio skin lesion triage score (investigational, test)' },
    ...(c.created ? { effectiveDateTime: c.created } : {}), ...(when ? { issued: when } : {}),
    result: scores.map(o => ({ reference: `urn:uuid:${o.id}` })),
    conclusion: `Nevio suggested: ${LEVEL_LABEL[c.nevio_suggestion] || ''}.${c.nevio_suggestion === 'routine' ? ` ${NOT_CLEAR}` : ''} Clinician's decision: ${LEVEL_LABEL[c.clinician_final] || ''}. Test only, not for patient care.`,
  };
  const note = {
    resourceType: 'DocumentReference', id: newId(), meta: HTEST, identifier, status: 'current', docStatus: 'preliminary',
    type: { text: 'Nevio skin lesion score (test)' }, ...(when ? { date: when } : {}),
    content: [{ attachment: { contentType: 'text/plain; charset=utf-8', data: utf8Base64(chartNote(c)), title: `Nevio ${c.case_id}` } }],
  };
  return { resourceType: 'Bundle', id: newId(), meta: HTEST, type: 'collection', ...(when ? { timestamp: when } : {}), entry: [report, ...scores, note].map(entry) };
}

// One case as an export row (strings), de-identified.
export function toRow(c) {
  const r = {};
  for (const k of COLUMNS) r[k] = '';
  Object.assign(r, {
    case_id: c.case_id, site: c.site, device: c.device, clinician: c.clinician || '',
    year: c.created ? String(new Date(c.created).getUTCFullYear()) : (c.year || ''),
    model: c.model || '',
    age: Number.isFinite(c.age) ? (c.age >= 90 ? '90+' : String(c.age)) : '',
    sex: c.sex || '', body_site: c.body_site || '', looks_like_mole: c.looks_like_mole || '',
    diameter_mm: num(c.diameter_mm, 1), skin_type: Number.isFinite(c.skin_type) ? String(c.skin_type) : '',
    family_history: c.family_history || '', sun_exposure: c.sun_exposure || '', cream: c.cream || '',
    photo_source: c.photo_source || '', photo_quality_ok: bool(c.photo_quality_ok), photo_quality_override: bool(c.photo_quality_override),
    sharpness: num(c.sharpness, 1), brightness: num(c.brightness, 1), contrast: num(c.contrast, 1),
    nevio_melanoma: num(c.nevio_melanoma, 4), nevio_other: num(c.nevio_other, 4), nevio_benign: num(c.nevio_benign, 4),
    nevio_suggestion: c.nevio_suggestion || '',
    photo_only_melanoma: num(c.photo_only_melanoma, 4), photo_only_other: num(c.photo_only_other, 4), photo_only_benign: num(c.photo_only_benign, 4),
    photo_only_suggestion: c.photo_only_suggestion || '',
    clinician_first: c.clinician_first || '', clinician_final: c.clinician_final || '', next_step: c.next_step || '',
    derm_seen: c.derm_seen || '', derm_urgency: c.derm_urgency || '', derm_diagnosis: c.derm_diagnosis || '', biopsy: c.biopsy || '',
  });
  return r;
}
const num = (v, d) => (Number.isFinite(v) ? String(Number(v.toFixed(d))) : '');
const bool = v => (v === true ? '1' : v === false ? '0' : '');

// A cell that starts like a formula is prefixed so spreadsheets show it as text.
const cell = v => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(cases) {
  return [COLUMNS.join(','), ...cases.map(c => { const r = toRow(c); return COLUMNS.map(k => cell(r[k])).join(','); })].join('\r\n') + '\r\n';
}

// RFC 4180 CSV, tolerant of a byte order mark and of LF line endings.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false, i = 0;
  const s = String(text).replace(/^\uFEFF/, '');
  while (i < s.length) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i += 2; continue; } q = false; i++; continue; }
      field += ch; i++; continue;
    }
    if (ch === '"') { q = true; i++; continue; }
    if (ch === ',') { row.push(field); field = ''; i++; continue; }
    if (ch === '\r' || ch === '\n') {
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      i += ch === '\r' && s[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    field += ch; i++;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// Reads a study export back into cases. Rows that don't fit the format are skipped and counted.
export function fromCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return { cases: [], skipped: 0, error: 'The file is empty.' };
  const head = rows[0].map(h => h.trim());
  if (!head.includes('case_id') || !head.includes('nevio_suggestion')) return { cases: [], skipped: 0, error: "This isn't a Nevio pilot export." };
  const cases = [];
  let skipped = 0;
  for (const raw of rows.slice(1)) {
    const r = {};
    head.forEach((h, j) => { r[h] = (raw[j] ?? '').trim().replace(/^'(?=[=+\-@])/, ''); });
    const c = fromRow(r);
    if (c) cases.push(c); else skipped++;
  }
  return { cases, skipped, error: '' };
}

export function fromRow(r) {
  if (!CASE_ID_RE.test(r.case_id || '') || !SITE_RE.test(r.site || '')) return null;
  for (const [k, allowed] of Object.entries(ENUMS)) if (r[k] !== undefined && !allowed.includes(r[k])) return null;
  const c = {
    case_id: r.case_id, site: r.site, device: r.device || r.case_id.split('-')[1], clinician: (r.clinician || '').slice(0, 8),
    year: /^\d{4}$/.test(r.year || '') ? r.year : '', model: (r.model || '').slice(0, 40),
    sex: r.sex || '', body_site: r.body_site || '', looks_like_mole: r.looks_like_mole || '',
    nevio_suggestion: r.nevio_suggestion, photo_only_suggestion: r.photo_only_suggestion || '',
    clinician_first: r.clinician_first, clinician_final: r.clinician_final, next_step: r.next_step || '',
    family_history: r.family_history || '', sun_exposure: r.sun_exposure || '', cream: r.cream || '',
    derm_seen: r.derm_seen || '', derm_urgency: r.derm_urgency || '', derm_diagnosis: r.derm_diagnosis || '', biopsy: r.biopsy || '',
    photo_source: r.photo_source || '',
    photo_quality_ok: r.photo_quality_ok === '1' ? true : r.photo_quality_ok === '0' ? false : undefined,
    photo_quality_override: r.photo_quality_override === '1',
  };
  const age = r.age === '90+' ? 90 : Number.parseInt(r.age, 10);
  if (Number.isFinite(age) && age >= 0 && age <= 120) c.age = age;
  const skin = Number.parseInt(r.skin_type, 10);
  if (skin >= 1 && skin <= 6) c.skin_type = skin;
  for (const k of NUMBERS) {
    const v = Number.parseFloat(r[k]);
    if (r[k] !== '' && r[k] !== undefined && Number.isFinite(v)) c[k] = v;
  }
  return c;
}

// One case from a backup file, kept field by field in the shape the app writes, so an edited file can't
// slip names, photos, or broken values into the records or the study export.
export function fromBackup(r) {
  if (!r || typeof r !== 'object' || typeof r.case_id !== 'string' || !CASE_ID_RE.test(r.case_id) || typeof r.site !== 'string' || !SITE_RE.test(r.site)) return null;
  if (!LEVELS.includes(r.nevio_suggestion)) return null;
  const pick = k => (typeof r[k] === 'string' && ENUMS[k].includes(r[k]) ? r[k] : '');
  const text = (v, re) => (typeof v === 'string' && re.test(v) ? v : '');
  const date = v => text(v, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
  const within = (v, lo, hi) => (typeof v === 'number' && v >= lo && v <= hi ? v : undefined);
  const whole = (v, lo, hi) => (Number.isInteger(v) ? within(v, lo, hi) : undefined);
  const c = {
    case_id: r.case_id, site: r.site, device: text(r.device, /^[A-Z]{2}$/) || r.case_id.split('-')[1], clinician: text(r.clinician, /^[A-Z0-9]{0,8}$/),
    created: date(r.created), updated: date(r.updated), year: text(r.year, /^\d{4}$/), model: text(r.model, /^[\w.-]{0,40}$/), app: text(r.app, /^[\w.-]{0,20}$/),
    sex: pick('sex'), body_site: pick('body_site'), looks_like_mole: pick('looks_like_mole'),
    age: whole(r.age, 0, 120), diameter_mm: within(r.diameter_mm, 0, 100), skin_type: whole(r.skin_type, 1, 6),
    photo_source: pick('photo_source'), photo_quality_ok: typeof r.photo_quality_ok === 'boolean' ? r.photo_quality_ok : undefined, photo_quality_override: r.photo_quality_override === true,
    nevio_suggestion: r.nevio_suggestion, photo_only_suggestion: pick('photo_only_suggestion'),
    clinician_first: pick('clinician_first'), clinician_final: pick('clinician_final'),
    next_step: pick('next_step'), recheck: pick('next_step') === 'watch' ? text(r.recheck, DAY_RE) : '',
    family_history: pick('family_history'), sun_exposure: pick('sun_exposure'), cream: pick('cream'),
    derm_seen: pick('derm_seen'), derm_urgency: pick('derm_urgency'), derm_diagnosis: pick('derm_diagnosis'), biopsy: pick('biopsy'),
  };
  for (const k of ['nevio_melanoma', 'nevio_other', 'nevio_benign', 'photo_only_melanoma', 'photo_only_other', 'photo_only_benign']) c[k] = within(r[k], 0, 1);
  for (const k of ['sharpness', 'brightness', 'contrast']) c[k] = within(r[k], 0, 1e9);
  for (const k of Object.keys(c)) if (c[k] === undefined) delete c[k];
  return c;
}

// Merges case lists by case ID; a later list wins, so a newer export replaces an older one.
export function mergeCases(...lists) {
  const by = new Map();
  for (const list of lists) for (const c of list) by.set(c.case_id, c);
  return [...by.values()].sort((a, b) => a.case_id.localeCompare(b.case_id));
}
