// The dermatoscopes we lend to pilot clinics: what we own, who has each one, and a loan email to go with it.
// Part of the team's admin (admin.js), so the same sign-in, same-origin, and escaping rules apply.
import { BASE_HEADERS, cleanLine, cleanText, esc, json, toCsv } from './util.js';
import { HTML_HEADERS, KIT, day, flash, html, layout, mailto, notFound, now, see, stamp } from './page.js';

export const TAG_RE = /^D\d{2,3}$/;
export const CONNECTS = [['phone', 'Clips onto a phone'], ['usb', 'Plugs in by USB'], ['own_app', 'Its own app or software']];
export const KIT_STATUSES = [['ready', 'Ready to lend'], ['lent', 'Lent'], ['check', 'Needs a check'], ['lost', 'Lost'], ['retired', 'Retired']];
const CONNECT = Object.fromEntries(CONNECTS), STATUS = Object.fromEntries(KIT_STATUSES);
const EVENT = { added: 'Added', lent: 'Lent', returned: 'Returned', ready: 'Ready to lend', check: 'Set aside for a check', lost: 'Marked lost', retired: 'Retired' };
const COLS = ['tag', 'model', 'connects', 'serial', 'status', 'site_code', 'lent_at', 'notes', 'created_at', 'updated_at'];
// how to photograph with each kind, as the app words it
const HOW = {
  phone: 'Clip it onto the phone, open Nevio there, start a new case, and tap Take a photo.',
  usb: 'Plug it into the computer, open Nevio there, start a new case, and choose Use the dermatoscope.',
  own_app: "Save the photo as a JPEG or PNG in the dermatoscope's own app, then start a new case in Nevio and choose that photo.",
};

const log = (env, tag, event, site = '') => env.DB.prepare('INSERT INTO equipment_log (tag, at, event, site_code) VALUES (?1, ?2, ?3, ?4)').bind(tag, now(), event, site).run();
export const atSite = async (env, code) => (await env.DB.prepare("SELECT tag, model FROM equipment WHERE site_code = ?1 AND status = 'lent' ORDER BY tag").bind(code).all()).results;

// ---- writes ----
export async function equipmentPost(env, parts, form) {
  if (parts[0] === 'equipment') return add(env, form);
  const item = await env.DB.prepare('SELECT * FROM equipment WHERE tag = ?1').bind(parts[1]).first();
  if (!item) return json({ ok: false, error: 'not_found' }, 404);
  if (parts[2] === 'lend') return lend(env, item, form);
  if (parts[2] === 'return') return giveBack(env, item, form);
  return update(env, item, form);
}

const fields = form => ({
  model: cleanLine(form.get('model') ?? '').slice(0, 120), connects: form.get('connects'),
  serial: cleanLine(form.get('serial') ?? '').slice(0, 80), notes: cleanText(form.get('notes') ?? '').slice(0, 2000),
});

async function add(env, form) {
  const f = fields(form), t = now();
  if (!f.model || !CONNECT[f.connects]) return see('/equipment', 'invalid');
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await env.DB.prepare('SELECT tag FROM equipment ORDER BY CAST(substr(tag, 2) AS INTEGER) DESC LIMIT 1').first();
    const tag = `D${String((last ? Number(last.tag.slice(1)) : 0) + 1 + attempt).padStart(2, '0')}`;
    try {
      await env.DB.prepare('INSERT INTO equipment (tag, created_at, model, connects, serial, notes, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?2)').bind(tag, t, f.model, f.connects, f.serial, f.notes).run();
    } catch (err) {
      if (/UNIQUE|constraint/i.test(String(err && err.message))) continue;
      throw err;
    }
    await log(env, tag, 'added');
    return see(`/e/${tag}`, 'added');
  }
  return json({ ok: false, error: 'busy' }, 409);
}

async function lend(env, item, form) {
  const code = String(form.get('site_code') || '');
  const site = await env.DB.prepare("SELECT code FROM sites WHERE code = ?1 AND status != 'closed'").bind(code).first();
  if (!site) return see(`/e/${item.tag}`, 'nosite');
  if (form.get('checked') !== '1') return see(`/e/${item.tag}`, 'unchecked');
  // only if it is still ready: two people lending the same one can't both succeed
  const r = await env.DB.prepare("UPDATE equipment SET status = 'lent', site_code = ?1, lent_at = ?2, updated_at = ?2 WHERE tag = ?3 AND status = 'ready'").bind(code, now(), item.tag).run();
  if (!r.meta || !r.meta.changes) return see(`/e/${item.tag}`, 'notready');
  await log(env, item.tag, 'lent', code);
  return see(`/e/${item.tag}`, 'lent');
}

// Back from a clinic, or not coming back. A returned one waits for a check before it can go out again.
async function giveBack(env, item, form) {
  const lost = form.get('outcome') === 'lost';
  const r = await env.DB.prepare("UPDATE equipment SET status = ?1, site_code = '', lent_at = '', updated_at = ?2 WHERE tag = ?3 AND status = 'lent'").bind(lost ? 'lost' : 'check', now(), item.tag).run();
  if (r.meta && r.meta.changes) await log(env, item.tag, lost ? 'lost' : 'returned', item.site_code);
  return see(`/e/${item.tag}`, lost ? 'lost' : 'returned');
}

async function update(env, item, form) {
  const f = fields(form);
  // lending and returning have their own buttons, so the history stays right
  const status = item.status === 'lent' ? 'lent' : form.get('status');
  if (!f.model || !CONNECT[f.connects] || !STATUS[status] || (status === 'lent') !== (item.status === 'lent')) return see(`/e/${item.tag}`, 'invalid');
  await env.DB.prepare('UPDATE equipment SET model = ?1, connects = ?2, serial = ?3, notes = ?4, status = ?5, updated_at = ?6 WHERE tag = ?7').bind(f.model, f.connects, f.serial, f.notes, status, now(), item.tag).run();
  if (status !== item.status) await log(env, item.tag, status);
  return see(`/e/${item.tag}`, 'saved');
}

// ---- pages ----
const pill = s => `<span class="st st-${esc(s === 'ready' ? 'active' : s)}">${esc(STATUS[s] || s)}</span>`;
const options = (list, on) => list.map(([k, l]) => `<option value="${k}"${k === on ? ' selected' : ''}>${esc(l)}</option>`).join('');
const NOTES = { added: 'Added. Write its tag on the device.', saved: 'Saved.', lent: 'Lent. Send the loan email below.', returned: 'Returned. Clean and test it, then set it to Ready to lend.', lost: 'Marked lost.', invalid: 'Give it a model and say how it connects.', nosite: 'Choose a site that is open.', unchecked: 'Clean and test it first, then check the box.', notready: "It isn't ready to lend." };

export async function equipmentPage(env, url, who) {
  const { results: rows } = await env.DB.prepare('SELECT e.*, s.clinic FROM equipment e LEFT JOIN sites s ON s.code = e.site_code ORDER BY e.tag').all();
  const { results: without } = await env.DB.prepare("SELECT code, clinic FROM sites WHERE status != 'closed' AND code NOT IN (SELECT site_code FROM equipment WHERE status = 'lent') ORDER BY created_at DESC LIMIT 100").all();
  const n = k => rows.filter(r => r.status === k).length;
  const body = rows.map(e => `<tr><td><a href="/e/${esc(e.tag)}"><b>${esc(e.tag)}</b></a></td><td>${esc(e.model)}<br><span class="m">${esc(CONNECT[e.connects] || '')}</span></td><td>${pill(e.status)}</td><td>${e.status === 'lent' ? `<a href="/s/${esc(e.site_code)}">${esc(e.site_code)}</a> ${esc(e.clinic || '(site deleted)')}<br><span class="m">since ${esc(day(e.lent_at))}</span>` : ''}</td></tr>`).join('');
  return html(layout('Equipment', who, `${flash(url, NOTES)}<p class="lead">The dermatoscopes we lend to clinics that don't have one. ${rows.length ? `${n('ready')} ready, ${n('lent')} lent, ${n('check')} waiting for a check.` : ''} <a href="${KIT}equipment-guide.md">How to choose, check, and lend one</a></p>
${rows.length ? `<table><thead><tr><th>Tag</th><th>Model</th><th>Status</th><th>Where</th></tr></thead><tbody>${body}</tbody></table>` : '<p class="m">Nothing yet. Add the first one below.</p>'}
<h2>Sites without one of ours</h2>
<p class="m">They may have their own. Ask before the setup visit.</p>
${without.length ? `<ul>${without.map(s => `<li><a href="/s/${esc(s.code)}">${esc(s.code)}</a> ${esc(s.clinic)}</li>`).join('')}</ul>` : '<p class="m">None.</p>'}
<h2>Add a dermatoscope</h2>
<form method="post" action="/equipment/new" class="stack">
<label>Maker and model<input name="model" maxlength="120" required autocomplete="off"></label>
<label>How it connects<select name="connects">${options(CONNECTS)}</select></label>
<label>Serial number <span class="m">(optional)</span><input name="serial" maxlength="80" autocomplete="off"></label>
<label>Notes <span class="m">(optional: what's in the box)</span><textarea name="notes" rows="3" maxlength="2000"></textarea></label>
<button type="submit">Add it</button></form>
<p class="m"><a href="/equipment.csv">Download equipment as CSV</a></p>`));
}

export function loanEmail(item, site) {
  return {
    subject: `Your Nevio dermatoscope (${item.tag})`,
    body: `Hello,

We're lending ${site.clinic} a dermatoscope to use with Nevio: ${item.model}, tag ${item.tag}.

Using it: ${HOW[item.connects]} Hold the lens flat on the skin with the polarized light on and the lesion in the middle.
Cleaning: wipe the lens and faceplate between people, the way the maker's instructions say.
While you have it: it's for use with Nevio and stays the team's. Tell us if it breaks or goes missing.
Returning it: when you're done, reply to this email and we'll arrange it.

Nevio is in testing: please don't use it for anyone's care yet.

The Nevio team`,
  };
}

export async function itemPage(env, tag, url, who) {
  const e = await env.DB.prepare('SELECT * FROM equipment WHERE tag = ?1').bind(tag).first();
  if (!e) return notFound(who, `Equipment ${tag}`);
  const site = e.status === 'lent' ? await env.DB.prepare('SELECT code, clinic, contact_email FROM sites WHERE code = ?1').bind(e.site_code).first() : null;
  const { results: history } = await env.DB.prepare('SELECT at, event, site_code FROM equipment_log WHERE tag = ?1 ORDER BY id DESC LIMIT 100').bind(tag).all();
  const { results: sites } = e.status === 'ready' ? await env.DB.prepare("SELECT code, clinic FROM sites WHERE status != 'closed' ORDER BY created_at DESC LIMIT 200").all() : { results: [] };
  const mail = site ? loanEmail(e, site) : null;
  const where = e.status === 'lent' ? `<h2>With ${site ? `<a href="/s/${esc(site.code)}">${esc(site.code)}</a> ${esc(site.clinic)}` : `${esc(e.site_code)} (site deleted)`}</h2>
<p class="m">Since ${esc(day(e.lent_at))}.</p>${mail && site.contact_email ? `<p><a class="btn ghost" href="${esc(mailto(site.contact_email, mail.subject, mail.body))}">Draft the loan email</a></p>` : ''}
<form method="post" action="/e/${esc(tag)}/return" class="stack"><label>What happened<select name="outcome"><option value="returned">It came back</option><option value="lost">It's lost</option></select></label><button type="submit">Save</button></form>`
    : e.status === 'ready' ? `<h2>Lend it</h2>${sites.length ? `<form method="post" action="/e/${esc(tag)}/lend" class="stack"><label>Site<select name="site_code">${options(sites.map(s => [s.code, `${s.code}: ${s.clinic}`]))}</select></label><label class="tick"><input type="checkbox" name="checked" value="1" required> It's clean, charged, and took a sharp photo in the app today</label><button type="submit">Lend it</button></form>` : '<p class="m">There are no open sites to lend to.</p>'}`
      : '';
  return html(layout(`${tag}: ${e.model}`, who, `${flash(url, NOTES)}<p class="crumb"><a href="/equipment">Equipment</a> / ${esc(tag)}</p>
<p>${pill(e.status)} <span class="m">${esc(CONNECT[e.connects] || '')}${e.serial ? `, serial ${esc(e.serial)}` : ''}</span></p>${where}
<h2>Details</h2>
<form method="post" action="/e/${esc(tag)}/update" class="stack">
<label>Maker and model<input name="model" maxlength="120" required autocomplete="off" value="${esc(e.model)}"></label>
<label>How it connects<select name="connects">${options(CONNECTS, e.connects)}</select></label>
<label>Serial number<input name="serial" maxlength="80" autocomplete="off" value="${esc(e.serial)}"></label>
${e.status === 'lent' ? '' : `<label>Status<select name="status">${options(KIT_STATUSES.filter(([k]) => k !== 'lent'), e.status)}</select></label>`}
<label>Notes<textarea name="notes" rows="3" maxlength="2000">${esc(e.notes)}</textarea></label>
<button type="submit">Save</button></form>
<h2>History</h2>
<ul>${history.map(l => `<li>${esc(stamp(l.at))}: ${esc(EVENT[l.event] || l.event)}${l.site_code ? ` (${esc(l.site_code)})` : ''}</li>`).join('')}</ul>`));
}

export async function equipmentCsv(env) {
  const { results } = await env.DB.prepare(`SELECT ${COLS.join(', ')} FROM equipment ORDER BY tag`).all();
  return new Response(toCsv(results, COLS), { headers: { ...BASE_HEADERS, ...HTML_HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="nevio-equipment.csv"' } });
}
