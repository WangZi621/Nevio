// The team's pilot pipeline, served only by the nevio-admin Worker behind Cloudflare Access.
// index.js has already checked the Access token before anything here runs.
//
//   GET  /                     requests, by stage            GET  /sites            pilot sites
//   GET  /r/<id>               one request, replies, enroll  GET  /s/<code>         one site, welcome email
//   POST /r/<id>/update        stage and notes               POST /s/<code>/update  status, study, users, notes
//   POST /r/<id>/enroll        make it pilot site S01, S02…  GET  /playbook         every step, request to results
//   GET  /r/<id>/delete        confirm, then POST to delete  GET  /signups.csv, /sites.csv
//
// Plain HTML forms and no script. Every value is escaped on the way out, every POST must come from this
// same origin (a forged form on another site is refused), and every write is a parameterised query.
import { BASE_HEADERS, cleanLine, cleanText, esc, json, toCsv, EMAIL_RE } from './util.js';
import { makeInvite, hashInvite } from './access.js';

export const STAGES = [
  ['new', 'New'], ['replied', 'Replied'], ['call', 'Call held'], ['interested', 'Letter of interest'],
  ['enrolled', 'Enrolled'], ['declined', 'Not now'],
];
export const SITE_STATUSES = [['setup', 'Setting up'], ['active', 'Active'], ['closed', 'Closed']];
const STAGE = Object.fromEntries(STAGES);
const SITE_STATUS = Object.fromEntries(SITE_STATUSES);
export const SIGNUP_COLS = ['created_at', 'name', 'role', 'organization', 'email', 'location', 'message', 'consent_updates', 'status', 'notes', 'site_code', 'updated_at'];
const SITE_COLS = ['code', 'created_at', 'clinic', 'contact_name', 'contact_email', 'study_ref', 'status', 'app_users', 'notes', 'updated_at', 'closed_at'];
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE_RE = /^S\d{2,3}$/;
const MAX_FORM = 16 * 1024;
const APP_URL = 'https://nevio.systems/app/';
const KIT = 'https://github.com/WangZi621/Nevio/blob/main/pilot-kit/';
const ACCESS_DASH = 'https://one.dash.cloudflare.com/';

const HTML_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Robots-Tag': 'noindex',
  'X-Frame-Options': 'DENY',
};

export async function adminRoute(request, env, url, who) {
  const path = url.pathname.replace(/^\/admin(?=\/|$)/, '') || '/';
  const m = request.method;
  const parts = path.split('/').filter(Boolean);

  if (m === 'POST') {
    const onRequest = parts.length === 3 && parts[0] === 'r' && ID_RE.test(parts[1]) && ['update', 'enroll', 'delete'].includes(parts[2]);
    const onSite = parts.length === 3 && parts[0] === 's' && CODE_RE.test(parts[1]) && ['update', 'invite'].includes(parts[2]);
    const newSite = path === '/sites/new';
    if (!onRequest && !onSite && !newSite) return json({ ok: false, error: 'method' }, 405);
    if (!sameOrigin(request, url)) return json({ ok: false, error: 'origin' }, 403);
    const form = await readForm(request);
    if (!form) return json({ ok: false, error: 'too_large' }, 413);
    if (newSite) return addSite(env, form);
    if (onSite && parts[2] === 'invite') return newInvite(env, parts[1], who);
    if (onSite) return updateSite(env, parts[1], form);
    if (parts[2] === 'update') return updateRequest(env, parts[1], form);
    if (parts[2] === 'enroll') return enroll(env, parts[1], form);
    return deleteRequest(env, parts[1]);
  }
  if (m !== 'GET') return json({ ok: false, error: 'method' }, 405);

  if (path === '/') return requestsPage(env, url, who);
  if (path === '/signups.csv') return csvDownload(env, 'signups');
  if (path === '/sites.csv') return csvDownload(env, 'sites');
  if (path === '/sites') return sitesPage(env, who);
  if (path === '/playbook') return html(layout('Playbook', who, playbook()));
  if (parts[0] === 'r' && ID_RE.test(parts[1] || '')) {
    if (parts.length === 2) return requestPage(env, parts[1], url, who);
    if (parts.length === 3 && parts[2] === 'delete') return deleteConfirm(env, parts[1], who);
  }
  if (parts[0] === 's' && CODE_RE.test(parts[1] || '') && parts.length === 2) return sitePage(env, parts[1], url, who);
  return json({ ok: false, error: 'not_found' }, 404);
}

// A browser always sends Origin on a form POST. Anything else (another site, a script without Origin) is refused.
function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  if (origin) return origin === url.origin;
  return request.headers.get('Sec-Fetch-Site') === 'same-origin';
}

async function readForm(request) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX_FORM) return null;
  const raw = await request.text();
  if (raw.length > MAX_FORM) return null;
  return new URLSearchParams(raw);
}

const now = () => new Date().toISOString();
const see = (where, note) => new Response(null, { status: 303, headers: { ...BASE_HEADERS, Location: note ? `${where}${where.includes('?') ? '&' : '?'}done=${note}` : where } });
const html = (body, status = 200) => new Response(body, { status, headers: { ...BASE_HEADERS, ...HTML_HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
const notFound = (who, what) => html(layout('Not found', who, `<p>${esc(what)} isn't here. It may have been deleted.</p><p><a href="/">Back to requests</a></p>`), 404);
const firstName = name => cleanLine(name).split(' ')[0] || 'there';
const day = iso => (iso ? String(iso).slice(0, 10) : '');
const stamp = iso => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '');

export function parseUsers(text) {
  const seen = new Set();
  for (const raw of String(text || '').split(/[\s,;]+/)) {
    const e = raw.trim().toLowerCase();
    if (e && e.length <= 160 && EMAIL_RE.test(e)) seen.add(e);
  }
  return [...seen].slice(0, 50);
}

// ---- writes ----
async function updateRequest(env, id, form) {
  const status = form.get('status');
  const notes = cleanText(form.get('notes') ?? '').slice(0, 4000);
  if (!STAGE[status]) return json({ ok: false, error: 'invalid' }, 400);
  const r = await env.DB.prepare('UPDATE signups SET status = ?1, notes = ?2, updated_at = ?3 WHERE id = ?4').bind(status, notes, now(), id).run();
  if (!r.meta || r.meta.changes === 0) return json({ ok: false, error: 'not_found' }, 404);
  return see(`/r/${id}`, 'saved');
}

// The next free site code (S01, S02, ...), inserting the row with it. Returns the code, or null if busy.
export async function insertSite(env, f) {
  const t = now();
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await env.DB.prepare("SELECT code FROM sites ORDER BY CAST(substr(code, 2) AS INTEGER) DESC LIMIT 1").first();
    const code = `S${String((last ? Number(last.code.slice(1)) : 0) + 1 + attempt).padStart(2, '0')}`;
    try {
      await env.DB.prepare(
        'INSERT INTO sites (code, created_at, signup_id, clinic, contact_name, contact_email, study_ref, status, app_users, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?2)'
      ).bind(code, t, f.signup_id || '', f.clinic, f.contact_name, f.contact_email, f.study_ref || '', 'setup', parseUsers(f.contact_email).join('\n')).run();
      return code;
    } catch (err) {
      if (/UNIQUE|constraint/i.test(String(err && err.message))) continue;
      throw err;
    }
  }
  return null;
}

// A site added straight from the sites page, for a clinic that never filled in the website's form.
async function addSite(env, form) {
  const clinic = cleanLine(form.get('clinic') ?? '').slice(0, 160);
  const contactName = cleanLine(form.get('contact_name') ?? '').slice(0, 120);
  const contactEmail = cleanLine(form.get('contact_email') ?? '').toLowerCase().slice(0, 160);
  if (!clinic || (contactEmail && !EMAIL_RE.test(contactEmail))) return see('/sites', 'invalid');
  const code = await insertSite(env, { clinic, contact_name: contactName || 'Not given', contact_email: contactEmail });
  return code ? see(`/s/${code}`, 'added') : json({ ok: false, error: 'busy' }, 409);
}

// A new invite code for a site, shown once; only its hash is kept. It replaces any earlier code.
async function newInvite(env, code, who) {
  const s = await env.DB.prepare('SELECT * FROM sites WHERE code = ?1').bind(code).first();
  if (!s) return notFound(who, `Site ${code}`);
  if (s.status === 'closed') return see(`/s/${code}`, 'closed');
  const invite = makeInvite();
  await env.DB.prepare('UPDATE sites SET invite_hash = ?1, invite_at = ?2, updated_at = ?2 WHERE code = ?3').bind(await hashInvite(invite), now(), code).run();
  const msg = inviteMessage(s, invite);
  return html(layout(`Invite code for ${s.code}`, who, `<p class="crumb"><a href="/sites">Sites</a> / <a href="/s/${esc(s.code)}">${esc(s.code)}</a> / Invite</p>
<p class="lead">Give this code to the clinicians at ${esc(s.clinic)}. It's shown only now: copy it before you leave this page. Making a new one stops this one working.</p>
<p class="invite"><b class="code">${esc(invite)}</b></p>
<h2>Message to send</h2>
<p class="m">Text or email it to the clinic contact. Anyone with the code and a work email can join this site's app users; you can remove anyone under App users on the site page.</p>
<textarea rows="12" readonly>${esc(msg.body)}</textarea>
${s.contact_email ? `<p><a class="btn ghost" href="${esc(mailto(s.contact_email, msg.subject, msg.body))}">Draft it as an email</a></p>` : ''}
<p><a href="/s/${esc(s.code)}">Back to ${esc(s.code)}</a></p>`));
}

export function inviteMessage(s, invite) {
  return {
    subject: `Your Nevio pilot invite (site ${s.code})`,
    body: `Here's how each clinician at ${s.clinic} gets into the Nevio pilot app:

1. Open https://nevio.systems/signin.html
2. Under "Have an invite code?", enter your work email and this invite code, then press Sign up and open the app: ${invite}
3. Cloudflare emails you a 6-digit code. Enter it, and the app opens with site code ${s.code} filled in.
4. Install it (Chrome or Edge: Install in the address bar; iPhone or iPad: Share, then Add to Home Screen).
5. Start with the practice case. It uses a sample photo and saves nothing.

After the first time, just sign in with your email at https://nevio.systems/signin.html.
Nevio is an investigational research tool: real patients only once the study's IRB approval is in place.

The Nevio team`,
  };
}

async function enroll(env, id, form) {
  const row = await env.DB.prepare('SELECT id, name, organization, email, site_code FROM signups WHERE id = ?1').bind(id).first();
  if (!row) return json({ ok: false, error: 'not_found' }, 404);
  if (row.site_code) return see(`/s/${row.site_code}`);
  const studyRef = cleanLine(form.get('study_ref') ?? '').slice(0, 80);
  const code = await insertSite(env, { signup_id: row.id, clinic: row.organization, contact_name: row.name, contact_email: String(row.email).toLowerCase(), study_ref: studyRef });
  if (!code) return json({ ok: false, error: 'busy' }, 409);
  await env.DB.prepare("UPDATE signups SET status = 'enrolled', site_code = ?1, updated_at = ?2 WHERE id = ?3").bind(code, now(), row.id).run();
  return see(`/s/${code}`, 'enrolled');
}

async function deleteRequest(env, id) {
  // take their email off a site that never started, and drop the site if nobody else is on it
  const r = await env.DB.prepare('SELECT email, site_code FROM signups WHERE id = ?1').bind(id).first();
  const s = r && r.site_code ? await env.DB.prepare('SELECT code, status, study_ref, app_users, contact_email FROM sites WHERE code = ?1').bind(r.site_code).first() : null;
  if (s && s.status === 'setup' && !s.study_ref) {
    const email = String(r.email).toLowerCase();
    const left = parseUsers(s.app_users).filter(u => u !== email);
    if (!left.length) await env.DB.prepare('DELETE FROM sites WHERE code = ?1').bind(s.code).run();
    else await env.DB.prepare("UPDATE sites SET app_users = ?1, contact_email = CASE WHEN lower(contact_email) = ?2 THEN ?3 ELSE contact_email END, updated_at = ?4 WHERE code = ?5")
      .bind(left.join('\n'), email, left[0], now(), s.code).run();
  }
  await env.DB.prepare('DELETE FROM signups WHERE id = ?1').bind(id).run();
  return see('/', 'deleted');
}

async function updateSite(env, code, form) {
  const status = form.get('status');
  if (!SITE_STATUS[status]) return json({ ok: false, error: 'invalid' }, 400);
  const site = await env.DB.prepare('SELECT status, closed_at, clinic FROM sites WHERE code = ?1').bind(code).first();
  if (!site) return json({ ok: false, error: 'not_found' }, 404);
  const clinic = cleanLine(form.get('clinic') ?? '').slice(0, 160) || site.clinic;
  await env.DB.prepare('UPDATE sites SET clinic = ?1 WHERE code = ?2').bind(clinic, code).run();
  const t = now();
  const closedAt = status === 'closed' ? (site.closed_at || t) : '';
  await env.DB.prepare('UPDATE sites SET status = ?1, study_ref = ?2, app_users = ?3, notes = ?4, updated_at = ?5, closed_at = ?6 WHERE code = ?7').bind(
    status,
    cleanLine(form.get('study_ref') ?? '').slice(0, 80),
    parseUsers(form.get('app_users')).join('\n'),
    cleanText(form.get('notes') ?? '').slice(0, 4000),
    t, closedAt, code,
  ).run();
  return see(`/s/${code}`, 'saved');
}

// ---- pages ----
async function requestsPage(env, url, who) {
  const want = url.searchParams.get('stage') || 'open';
  const { results: rows } = await env.DB.prepare(
    'SELECT id, created_at, name, role, organization, location, status, updated_at, site_code FROM signups ORDER BY created_at DESC LIMIT 1000'
  ).all();
  const counts = Object.fromEntries(STAGES.map(([k]) => [k, 0]));
  for (const r of rows) counts[STAGE[r.status] ? r.status : 'new']++;
  const shown = rows.filter(r => want === 'all' ? true : want === 'open' ? r.status !== 'declined' : r.status === want);
  const chip = (k, label, n) => `<a class="chip${want === k ? ' on' : ''}" href="/?stage=${k}">${esc(label)} <b>${n}</b></a>`;
  const chips = [chip('open', 'Open', rows.length - counts.declined), ...STAGES.map(([k, l]) => chip(k, l, counts[k])), chip('all', 'All', rows.length)].join('');
  const body = shown.map(r => `<tr><td>${esc(day(r.created_at))}</td><td><a href="/r/${esc(r.id)}">${esc(r.organization)}</a></td><td>${esc(r.name)}<br><span class="m">${esc(r.role)}</span></td><td>${esc(r.location)}</td><td><span class="st st-${esc(r.status)}">${esc(STAGE[r.status] || r.status)}</span>${r.site_code ? ` <a href="/s/${esc(r.site_code)}">${esc(r.site_code)}</a>` : ''}</td><td>${esc(day(r.updated_at))}</td></tr>`).join('');
  const done = flash(url, { deleted: 'Request deleted.' });
  return html(layout('Pilot requests', who, `${done}<p class="lead">Each request moves from New to Enrolled. Open one to reply, add notes, or enroll the clinic as a pilot site. <a href="/playbook">How each step works</a></p>
<nav class="chips" aria-label="Stages">${chips}</nav>
${shown.length ? `<table><thead><tr><th>Received</th><th>Clinic</th><th>Who</th><th>City and state</th><th>Stage</th><th>Updated</th></tr></thead><tbody>${body}</tbody></table>` : '<p class="m">Nothing at this stage.</p>'}
<p class="m"><a href="/signups.csv">Download all requests as CSV</a></p>`));
}

async function requestPage(env, id, url, who) {
  const r = await env.DB.prepare('SELECT * FROM signups WHERE id = ?1').bind(id).first();
  if (!r) return notFound(who, 'This request');
  const first = firstName(r.name);
  const options = STAGES.map(([k, l]) => `<option value="${k}"${r.status === k ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const t = templates(r, first);
  const replies = t.map(x => `<li><a class="btn ghost" href="${esc(mailto(r.email, x.subject, x.body))}">${esc(x.label)}</a> <span class="m">${esc(x.note)}</span></li>`).join('');
  const enrollBox = r.site_code
    ? `<p>Can sign in to the pilot app as pilot site <a href="/s/${esc(r.site_code)}"><b>${esc(r.site_code)}</b></a>. To take that back, remove the email or close the site on its page.</p>`
    : `<form method="post" action="/r/${esc(r.id)}/enroll" class="stack"><label>IRB protocol number <span class="m">(optional, add it later if the study isn't approved yet)</span><input name="study_ref" maxlength="80" autocomplete="off"></label><button type="submit">Enroll ${esc(r.organization)} as a pilot site</button></form>`;
  const done = flash(url, { saved: 'Saved.' });
  return html(layout(r.organization, who, `${done}<p class="crumb"><a href="/">Requests</a> / ${esc(r.organization)}</p>
<dl class="facts">
<dt>Name</dt><dd>${esc(r.name)}</dd><dt>Role</dt><dd>${esc(r.role)}</dd>
<dt>Email</dt><dd><a href="mailto:${esc(r.email)}">${esc(r.email)}</a></dd><dt>City and state</dt><dd>${esc(r.location)}</dd>
<dt>Received</dt><dd>${esc(stamp(r.created_at))} UTC</dd><dt>Updates</dt><dd>${r.consent_updates ? 'Yes, wants occasional updates' : 'No, pilot emails only'}</dd>
<dt>Privacy notice</dt><dd>Version ${esc(r.policy_version)}</dd>
</dl>
<h2>Their message</h2><p class="msg">${r.message ? esc(r.message) : '<span class="m">No message.</span>'}</p>
<h2>Stage and notes</h2>
<form method="post" action="/r/${esc(r.id)}/update" class="stack">
<label>Stage<select name="status">${options}</select></label>
<label>Notes for the team <span class="m">(no patient information)</span><textarea name="notes" rows="5" maxlength="4000">${esc(r.notes)}</textarea></label>
<button type="submit">Save</button></form>
<h2>Reply</h2><p class="m">Each opens a drafted email in your mail app. Read it, change what you like, then send it and set the stage above.</p>
<ul class="replies">${replies}</ul>
<h2>Pilot app and site</h2><p class="m">A clinician with a work email gets this on their own when they send the form. Otherwise, Enroll gives the clinic a site code and lets this email sign in.</p>${enrollBox}
<h2>Delete</h2><p class="m">If they ask us to delete their details. <a href="/r/${esc(r.id)}/delete">Delete this request</a></p>`));
}

async function deleteConfirm(env, id, who) {
  const r = await env.DB.prepare('SELECT id, name, organization FROM signups WHERE id = ?1').bind(id).first();
  if (!r) return notFound(who, 'This request');
  return html(layout('Delete this request?', who, `<p>This deletes ${esc(r.name)}'s request from ${esc(r.organization)} for good. A pilot site made from it stays, with its own contact details.</p>
<form method="post" action="/r/${esc(r.id)}/delete"><button type="submit" class="danger">Delete for good</button> <a href="/r/${esc(r.id)}">Keep it</a></form>`));
}

async function sitesPage(env, who) {
  const { results: rows } = await env.DB.prepare('SELECT * FROM sites ORDER BY created_at DESC LIMIT 500').all();
  const body = rows.map(s => `<tr><td><a href="/s/${esc(s.code)}"><b>${esc(s.code)}</b></a></td><td>${esc(s.clinic)}</td><td>${esc(s.contact_name)}<br><span class="m">${esc(s.contact_email)}</span></td><td>${esc(s.study_ref) || '<span class="m">Not yet</span>'}</td><td><span class="st st-${esc(s.status)}">${esc(SITE_STATUS[s.status] || s.status)}</span></td><td>${esc(day(s.created_at))}</td></tr>`).join('');
  return html(layout('Pilot sites', who, `<p class="lead">Clinics enrolled from a request. Each site's page has its checklist and welcome email.</p>
${rows.length ? `<table><thead><tr><th>Site</th><th>Clinic</th><th>Contact</th><th>IRB protocol</th><th>Status</th><th>Enrolled</th></tr></thead><tbody>${body}</tbody></table>` : '<p class="m">No sites yet. Enroll one from a request, or add one below.</p>'}
<h2>Add a site</h2>
<p class="m">For a clinic that didn't use the website's form. Then make an invite code on its page.</p>
<form method="post" action="/sites/new" class="stack">
<label>Clinic<input name="clinic" maxlength="160" required autocomplete="off"></label>
<label>Contact name <span class="m">(optional)</span><input name="contact_name" maxlength="120" autocomplete="off"></label>
<label>Contact work email <span class="m">(optional; can sign in to the app)</span><input name="contact_email" type="email" maxlength="160" autocomplete="off"></label>
<button type="submit">Add the site</button></form>
<p class="m"><a href="/sites.csv">Download sites as CSV</a></p>`));
}

async function sitePage(env, code, url, who) {
  const s = await env.DB.prepare('SELECT * FROM sites WHERE code = ?1').bind(code).first();
  if (!s) return notFound(who, `Site ${code}`);
  const options = SITE_STATUSES.map(([k, l]) => `<option value="${k}"${s.status === k ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const users = parseUsers(s.app_users);
  const w = welcome(s);
  const done = flash(url, { saved: 'Saved.', enrolled: `Enrolled as site ${s.code}. Work through the checklist below.`, added: `Added as site ${s.code}. Make an invite code below.`, closed: 'This site is closed, so it gets no invite code.' });
  return html(layout(`Site ${s.code}: ${s.clinic}`, who, `${done}<p class="crumb"><a href="/sites">Sites</a> / ${esc(s.code)}</p>
<dl class="facts">
<dt>Site code</dt><dd><b class="code">${esc(s.code)}</b></dd><dt>Clinic</dt><dd>${esc(s.clinic)}</dd>
<dt>Contact</dt><dd>${esc(s.contact_name)}, <a href="mailto:${esc(s.contact_email)}">${esc(s.contact_email)}</a></dd>
<dt>Enrolled</dt><dd>${esc(day(s.created_at))}</dd>${s.signup_id ? `<dt>Request</dt><dd><a href="/r/${esc(s.signup_id)}">Original request</a></dd>` : ''}
</dl>
<h2>Checklist</h2>
<ol class="check">
<li><b>IRB approval.</b> The study needs IRB approval before any patient is seen. Add the protocol number below once it's approved. <a href="${KIT}irb-checklist.md">IRB checklist</a></li>
<li><b>App access.</b> Make an invite code and send it to the clinic: each clinician enters their work email and the code once at nevio.systems/signin.html and joins App users below. You can also type emails into App users yourself. Only App users of a site that isn't closed can sign in, and closing the site shuts them all out.
<form method="post" action="/s/${esc(s.code)}/invite" class="inline"><button type="submit" class="ghost">${s.invite_hash ? 'Make a new invite code' : 'Make an invite code'}</button></form>
<span class="m">${s.invite_hash ? `Current code made ${esc(stamp(s.invite_at))}. A new one stops it working.` : 'No invite code yet.'}</span></li>
<li><b>Welcome email.</b> <a class="btn ghost" href="${esc(mailto(s.contact_email, w.subject, w.body))}">Draft the welcome email</a></li>
<li><b>Setup visit and training.</b> Install the app on the clinic's devices, enter site code ${esc(s.code)}, run the practice case together. <a href="${KIT}training-guide.md">Training guide</a></li>
<li><b>Monthly export.</b> Ask for the app's export file each month, then load it in the app's Results to see how Nevio is doing. Set the status to Active once the first patient is seen.</li>
<li><b>Close.</b> Ask for a final export, send the clinic their summary, and set the status to Closed.</li>
</ol>
<h2>Details</h2>
<form method="post" action="/s/${esc(s.code)}/update" class="stack">
<label>Clinic<input name="clinic" maxlength="160" autocomplete="off" value="${esc(s.clinic)}"></label>
<label>Status<select name="status">${options}</select></label>
<label>IRB protocol number<input name="study_ref" maxlength="80" autocomplete="off" value="${esc(s.study_ref)}"></label>
<label>App users <span class="m">(work emails, one per line)</span><textarea name="app_users" rows="4">${esc(users.join('\n'))}</textarea></label>
<label>Notes for the team <span class="m">(no patient information)</span><textarea name="notes" rows="5" maxlength="4000">${esc(s.notes)}</textarea></label>
<button type="submit">Save</button></form>`));
}

async function csvDownload(env, what) {
  const sites = what === 'sites';
  const { results } = await env.DB.prepare(sites ? `SELECT ${SITE_COLS.join(', ')} FROM sites ORDER BY created_at DESC` : `SELECT ${SIGNUP_COLS.join(', ')} FROM signups ORDER BY created_at DESC LIMIT 5000`).all();
  return new Response(toCsv(results, sites ? SITE_COLS : SIGNUP_COLS), {
    headers: { ...BASE_HEADERS, ...HTML_HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="nevio-${what}.csv"` },
  });
}

function flash(url, notes) {
  const k = url.searchParams.get('done');
  return k && notes[k] ? `<p class="flash" role="status">${esc(notes[k])}</p>` : '';
}

// ---- the drafted emails ----
export function mailto(to, subject, body) {
  return `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function templates(r, first) {
  const org = r.organization;
  return [
    {
      label: 'First reply', note: 'Asks for times for a short call.',
      subject: 'Your Nevio pilot request',
      body: `Hi ${first},

Thanks for asking about a Nevio research pilot at ${org}.

The next step is a short call, about 20 minutes. We show Nevio on a real case, answer your questions and talk through what a pilot would ask of your team. Which two or three times next week suit you?

If you'd like to see it first, the model runs on sample photos at https://nevio.systems/demo.html.

Thanks,
The Nevio team
https://nevio.systems`,
    },
    {
      label: 'After the call', note: 'Sends the letter of interest. Attach it from the pilot kit.',
      subject: `Next step for a Nevio pilot at ${org}`,
      body: `Hi ${first},

Thanks for your time today. As we discussed, the next step is a one-page letter of interest. It isn't a contract. It says ${org} would like to take part if the study is approved, and it goes in with the study's IRB application.

The draft is attached. Change anything you like, then sign it and send it back.

Once the IRB approves the study, we'll set up a visit to install Nevio and train your team.

Thanks,
The Nevio team`,
    },
    {
      label: 'Not now', note: 'For a clinic outside the first pilot area.',
      subject: 'Your Nevio pilot request',
      body: `Hi ${first},

Thanks again for your interest in Nevio. Our first pilots are with primary care clinics in southeastern Pennsylvania, so we can't include ${org} yet. If we open pilots in your area, we'll let you know.

Thanks,
The Nevio team`,
    },
  ];
}

export function welcome(s) {
  const study = s.study_ref ? ` The study's IRB protocol number is ${s.study_ref}.` : '';
  return {
    subject: `Getting started with the Nevio pilot (site ${s.code})`,
    body: `Hi ${firstName(s.contact_name)},

${s.clinic} is set up as Nevio pilot site ${s.code}.${study} Here's how to start.

1. On the computer or phone you'll use, open ${APP_URL} and sign in with your work email. You'll get a one-time code by email.
2. Install it. In Chrome or Edge, choose Install in the address bar. On an iPhone or iPad, tap Share, then Add to Home Screen. It then opens like any other app and works offline.
3. The first time it opens, enter your site code: ${s.code}.
4. For each patient enrolled in the study, record a case: the photo, the details, your own decision, then Nevio's suggestion and your final decision. Write the case ID in the patient's record.
5. When the dermatologist's decision or the biopsy result comes back, open the case and add it.
6. At the end of each month, choose Export and send us the file. It holds no names, dates of birth, or photos.

We'll go through all of this at the setup visit. Reply here with any questions.

Thanks,
The Nevio team`,
  };
}

function playbook() {
  const step = (n, title, text) => `<li><h3>${n}. ${esc(title)}</h3><p>${text}</p></li>`;
  return `<p class="lead">From a pilot request to knowing whether Nevio works. The stage names match the requests page.</p>
<ol class="play">
${step(1, 'Request arrives', 'It lands here as <b>New</b> (and in the team inbox). A clinician who used a work email can already open the pilot app for practice; personal addresses and other roles wait for you to press <b>Enroll</b>. Reply within two business days with the <i>First reply</i> draft, then set the stage to <b>Replied</b>.')}
${step(2, 'Short call', 'Show Nevio on a real case (the demo page works), answer questions, and check the fit: primary care, southeastern Pennsylvania, one clinician who will lead it, and a way to log the dermatologist\'s decision and biopsy result. Set <b>Call held</b>.')}
${step(3, 'Letter of interest', `Send the <i>After the call</i> draft with the <a href="${KIT}letter-of-interest.md">letter of interest</a> attached. When it comes back signed, set <b>Letter of interest</b>.`)}
${step(4, 'IRB approval', `One protocol covers every site, led by a clinician investigator. Signed letters go in with the application. <a href="${KIT}study-protocol.md">Study protocol outline</a> and <a href="${KIT}irb-checklist.md">IRB checklist</a>.`)}
${step(5, 'Enroll the site', 'On the request, choose Enroll if it has no site yet. The site gets a code (S01, S02, and so on). Its page has the checklist: app access, the welcome email, the setup visit, and training. Patients only after the IRB approves.')}
${step(6, 'Run the pilot', `Clinicians record each consenting patient in the pilot app at <a href="${APP_URL}">${APP_URL}</a>: the photo, the details, their own decision, Nevio's suggestion, their final decision. Later they add the dermatologist's decision and the biopsy result. Nothing leaves the device until the clinic exports it.`)}
${step(7, 'See whether it works', 'Each month the site sends its export file (no names, dates of birth, or photos). Open the pilot app, choose Results, and load every site\'s file: it shows Nevio\'s sensitivity and specificity against biopsy, its agreement with dermatologists, and whether clinicians decided better with Nevio than without.')}
${step(8, 'Close', 'Final export, a summary for the clinic, and set the site to <b>Closed</b>. Closed sites are deleted two years later.')}
</ol>
<p class="m">Everything for the study, in one place: <a href="${KIT}README.md">the pilot kit</a>.</p>`;
}

function layout(title, who, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | Nevio team</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}
body{margin:0;background:#05080A;color:#EAF0EE;font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
header{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;padding:14px 28px;border-bottom:1px solid rgba(234,240,238,.12)}
header b{font-weight:600;letter-spacing:-.01em;margin-right:12px}header nav{display:flex;gap:16px;flex-wrap:wrap}header .who{margin-left:auto;color:#7D8A88;font-size:13px}
main{max-width:1100px;padding:28px}
h1{font-weight:500;font-size:30px;letter-spacing:-.02em;margin:0 0 8px}h2{font-weight:500;font-size:19px;margin:32px 0 8px}h3{font-weight:500;font-size:16px;margin:0 0 4px}
p{margin:0 0 12px;max-width:72ch}.lead{color:#A5B2B0}.m{color:#7D8A88}.crumb{color:#7D8A88;margin:0 0 6px}
a{color:#D7F25A}a:focus-visible,button:focus-visible,select:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid #D7F25A;outline-offset:2px}
table{border-collapse:collapse;width:100%;margin:12px 0}th,td{text-align:left;vertical-align:top;padding:9px 10px;border-bottom:1px solid rgba(234,240,238,.1)}th{color:#A5B2B0;font-weight:500}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}.chip{border:1px solid rgba(234,240,238,.15);border-radius:6px;padding:5px 10px;color:#EAF0EE;text-decoration:none}.chip b{font-weight:500;color:#A5B2B0;margin-left:4px}.chip.on{border-color:#D7F25A}
.st{display:inline-block;border-radius:6px;padding:1px 8px;font-size:13px;background:rgba(234,240,238,.08)}.st-new{background:#D7F25A;color:#0A1412}.st-enrolled,.st-active{background:rgba(76,201,160,.2)}.st-declined,.st-closed{color:#7D8A88}
.facts{display:grid;grid-template-columns:max-content 1fr;gap:6px 18px;margin:16px 0}.facts dt{color:#7D8A88}.facts dd{margin:0}
.msg{white-space:pre-wrap;background:#0A1013;border:1px solid rgba(234,240,238,.1);border-radius:8px;padding:12px 14px}
.stack{display:grid;gap:12px;max-width:560px}label{display:grid;gap:4px;color:#A5B2B0}
input,select,textarea{font:inherit;color:#EAF0EE;background:#0A1013;border:1px solid rgba(234,240,238,.2);border-radius:6px;padding:8px 10px}
button,.btn{font:inherit;font-weight:500;justify-self:start;background:#D7F25A;color:#0A1412;border:0;border-radius:6px;padding:8px 16px;cursor:pointer;text-decoration:none;display:inline-block}
.btn.ghost{background:transparent;color:#EAF0EE;border:1px solid rgba(234,240,238,.25)}button.danger{background:#FF6B5E}
.replies{list-style:none;padding:0;display:grid;gap:10px}.check{display:grid;gap:10px;padding-left:20px}.play{list-style:none;padding:0;display:grid;gap:18px}
.flash{border-left:3px solid #D7F25A;padding:8px 12px;background:#0A1013}.code{font-size:20px;letter-spacing:.02em}.invite .code{font-size:34px;letter-spacing:.08em}form.inline{display:inline-block;margin:8px 12px 0 0}textarea[readonly]{width:100%;max-width:640px}
</style></head><body>
<header><b>Nevio team</b><nav><a href="/">Requests</a><a href="/sites">Sites</a><a href="/playbook">Playbook</a></nav><span class="who">Signed in as ${esc(who || 'team')}</span></header>
<main><h1>${esc(title)}</h1>${body}</main></body></html>`;
}
