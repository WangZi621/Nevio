// The team's pilot pipeline, end to end, against a real SQLite database built from the migrations:
// a request comes in, the team replies, holds the call, gets the letter, enrolls the clinic as a site,
// fills in the site's checklist, deletes a request on demand, and the nightly purge keeps its promises.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { resetJwksCache, purge } from '../src/index.js';
import { parseUsers, mailto, templates } from '../src/admin.js';

// A tiny stand-in for the D1 binding over node:sqlite (same SQL, same ?1 parameters).
function d1() {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const wrap = (sql, args = []) => ({
    bind: (...a) => wrap(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return { prepare: sql => wrap(sql), raw: db };
}

const b64url = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ORIGIN = 'https://admin.example';

async function setup() {
  const k = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', k.publicKey)), kid: 'k1' };
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }));
  resetJwksCache();
  const now = Math.floor(Date.now() / 1000);
  const h = b64url(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
  const p = b64url(JSON.stringify({ aud: ['aud-1'], iss: 'https://t.cloudflareaccess.com', exp: now + 600, email: 'team@nevio.example' }));
  const sig = b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k.privateKey, new TextEncoder().encode(`${h}.${p}`))));
  const DB = d1();
  const env = { DB, MODE: 'admin', ACCESS_TEAM_DOMAIN: 't.cloudflareaccess.com', ACCESS_AUD: 'aud-1' };
  const token = `${h}.${p}.${sig}`;
  const get = path => worker.fetch(new Request(`${ORIGIN}${path}`, { headers: { 'Cf-Access-Jwt-Assertion': token } }), env, { waitUntil() {} });
  const post = (path, fields, origin = ORIGIN) => worker.fetch(new Request(`${ORIGIN}${path}`, {
    method: 'POST', redirect: 'manual',
    headers: { 'Cf-Access-Jwt-Assertion': token, 'Content-Type': 'application/x-www-form-urlencoded', ...(origin ? { Origin: origin } : {}) },
    body: new URLSearchParams(fields).toString(),
  }), env, { waitUntil() {} });
  const add = (over = {}) => {
    const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), name: 'Dana Lee', role: 'Physician', organization: 'Acme Family Medicine', email: 'dana@acme.org', location: 'Media, PA', message: 'We see a lot of skin checks.', consent_contact: 1, consent_updates: 0, policy_version: '2026-12-01', source: 'https://nevio.systems', ...over };
    DB.raw.prepare(`INSERT INTO signups (${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
    return row;
  };
  return { env, DB, get, post, add };
}

test('pipeline: reply, call, letter, enroll, site checklist', async () => {
  const realFetch = globalThis.fetch;
  try {
    const { DB, get, post, add } = await setup();
    const r = add();
    add({ organization: '<b>Evil</b> Clinic', name: '<img src=x onerror=alert(1)>', email: 'x@evil.org' });

    // the list shows both, escaped, with stage counts
    let res = await get('/');
    assert.equal(res.status, 200);
    let html = await res.text();
    assert.ok(html.includes('Acme Family Medicine'));
    assert.ok(html.includes('&lt;b&gt;Evil&lt;/b&gt;') && !html.includes('<img src=x'), 'escaped');
    assert.match(html, /New <b>2<\/b>/);
    assert.match(res.headers.get('content-security-policy'), /form-action 'self'/);

    // one request: facts, drafted replies, enroll form
    res = await get(`/r/${r.id}`);
    html = await res.text();
    assert.ok(html.includes('mailto:dana@acme.org?subject=Your%20Nevio%20pilot%20request'));
    assert.ok(html.includes('Hi%20Dana%2C'), 'first name in the draft');
    assert.ok(html.includes(`action="/r/${r.id}/enroll"`));

    // stage and notes save; a forged cross-site post is refused; a bad stage is refused
    assert.equal((await post(`/r/${r.id}/update`, { status: 'replied', notes: 'x' }, 'https://evil.example')).status, 403);
    assert.equal((await post(`/r/${r.id}/update`, { status: 'replied', notes: 'x' }, null)).status, 403, 'no Origin, no Sec-Fetch-Site');
    assert.equal((await post(`/r/${r.id}/update`, { status: 'hacked' })).status, 400);
    res = await post(`/r/${r.id}/update`, { status: 'call', notes: 'Call on Tue.\nDr Lee leads it.' });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), `/r/${r.id}?done=saved`);
    let row = DB.raw.prepare('SELECT status, notes, updated_at FROM signups WHERE id = ?').get(r.id);
    assert.equal(row.status, 'call');
    assert.equal(row.notes, 'Call on Tue.\nDr Lee leads it.');
    assert.ok(row.updated_at);
    assert.ok((await (await get(`/r/${r.id}?done=saved`)).text()).includes('Saved.'));

    // enroll: becomes site S01, the request is marked enrolled, a second enroll goes to the same site
    res = await post(`/r/${r.id}/enroll`, { study_ref: 'IRB-2027-014' });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/s/S01?done=enrolled');
    row = DB.raw.prepare('SELECT status, site_code FROM signups WHERE id = ?').get(r.id);
    assert.deepEqual({ ...row }, { status: 'enrolled', site_code: 'S01' });
    const site = DB.raw.prepare('SELECT * FROM sites WHERE code = ?').get('S01');
    assert.equal(site.clinic, 'Acme Family Medicine');
    assert.equal(site.study_ref, 'IRB-2027-014');
    assert.equal(site.app_users, 'dana@acme.org');
    assert.equal(site.status, 'setup');
    assert.equal((await post(`/r/${r.id}/enroll`, {})).headers.get('location'), '/s/S01');
    const r2 = add({ email: 'b@b.org', organization: 'Second Clinic' });
    assert.equal((await post(`/r/${r2.id}/enroll`, {})).headers.get('location'), '/s/S02?done=enrolled');

    // the site page: checklist, welcome email with the code and the app link
    res = await get('/s/S01?done=enrolled');
    html = await res.text();
    assert.ok(html.includes('Enrolled as site S01.'));
    assert.ok(html.includes('Getting%20started%20with%20the%20Nevio%20pilot%20(site%20S01)'));
    assert.ok(html.includes(encodeURIComponent('https://nevio.systems/app/')));
    assert.ok(html.includes('IRB-2027-014'));

    // site details: status, app users cleaned and de-duplicated, closing stamps closed_at
    res = await post('/s/S01/update', { status: 'active', study_ref: 'IRB-2027-014', app_users: 'Dana@Acme.org, nurse@acme.org\nnot-an-email\nnurse@acme.org', notes: 'Visit done.' });
    assert.equal(res.status, 303);
    let s = DB.raw.prepare('SELECT status, app_users, notes, closed_at FROM sites WHERE code = ?').get('S01');
    assert.equal(s.status, 'active');
    assert.equal(s.app_users, 'dana@acme.org\nnurse@acme.org');
    assert.equal(s.closed_at, '');
    await post('/s/S01/update', { status: 'closed', study_ref: '', app_users: '', notes: '' });
    s = DB.raw.prepare('SELECT status, closed_at FROM sites WHERE code = ?').get('S01');
    assert.equal(s.status, 'closed');
    assert.ok(s.closed_at);
    assert.equal((await post('/s/S01/update', { status: 'gone' })).status, 400);

    // lists and CSVs
    assert.ok((await (await get('/sites')).text()).includes('Second Clinic'));
    const csv = await (await get('/sites.csv')).text();
    assert.ok(csv.startsWith('code,created_at,clinic'));
    assert.ok((await (await get('/signups.csv')).text()).includes('"enrolled"'));
    assert.equal((await get('/playbook')).status, 200);

    // unknown things
    assert.equal((await get('/r/not-an-id')).status, 404);
    assert.equal((await get(`/r/${crypto.randomUUID()}`)).status, 404);
    assert.equal((await get('/s/S99')).status, 404);
    assert.equal((await post('/r/abc/update', {})).status, 405);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('pipeline: delete on request, and the nightly purge', async () => {
  const realFetch = globalThis.fetch;
  try {
    const { env, DB, get, post, add } = await setup();
    const r = add();
    const confirm = await (await get(`/r/${r.id}/delete`)).text();
    assert.ok(confirm.includes('Delete for good'));
    assert.equal(DB.raw.prepare('SELECT COUNT(*) AS n FROM signups').get().n, 1, 'opening the confirm page deletes nothing');
    const res = await post(`/r/${r.id}/delete`, {});
    assert.equal(res.headers.get('location'), '/?done=deleted');
    assert.equal(DB.raw.prepare('SELECT COUNT(*) AS n FROM signups').get().n, 0);
    assert.ok((await (await get('/?done=deleted')).text()).includes('Request deleted.'));

    // purge: requests past retention go; closed sites go two years after closing; open sites stay
    const old = new Date(Date.now() - 800 * 86400000).toISOString();
    add({ created_at: old, email: 'old@x.org' });
    add({ email: 'new@x.org' });
    const ins = DB.raw.prepare("INSERT INTO sites (code, created_at, clinic, contact_name, contact_email, status, closed_at) VALUES (?, ?, 'C', 'N', 'e@x.org', ?, ?)");
    ins.run('S01', old, 'closed', old);
    ins.run('S02', old, 'closed', new Date().toISOString());
    ins.run('S03', old, 'active', '');
    await purge({ ...env, RETENTION_DAYS: '730' });
    assert.deepEqual(DB.raw.prepare('SELECT email FROM signups').all().map(x => x.email), ['new@x.org']);
    assert.deepEqual(DB.raw.prepare('SELECT code FROM sites ORDER BY code').all().map(x => x.code), ['S02', 'S03']);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('equipment: add, lend, return, check, and never lend one twice', async () => {
  const realFetch = globalThis.fetch;
  try {
    const { DB, get, post } = await setup();
    const at = async (path, fields) => (await post(path, fields)).headers.get('location');
    assert.equal(await at('/sites/new', { clinic: 'Acme <Family>', contact_email: 'dana@acme.org' }), '/s/S01?done=added');
    assert.equal(await at('/sites/new', { clinic: 'Beta Clinic' }), '/s/S02?done=added');
    assert.ok((await (await get('/equipment')).text()).includes('Nothing yet'));

    assert.equal(await at('/equipment/new', { model: '', connects: 'usb' }), '/equipment?done=invalid');
    assert.equal(await at('/equipment/new', { model: 'X', connects: 'telepathy' }), '/equipment?done=invalid');
    assert.equal(await at('/equipment/new', { model: '<img src=x> Scope', connects: 'phone', serial: '=1+1' }), '/e/D01?done=added');
    assert.equal(await at('/equipment/new', { model: 'USB scope', connects: 'usb' }), '/e/D02?done=added');
    assert.ok(!(await (await get('/equipment')).text()).includes('<img src=x'), 'escaped');

    // lending needs an open site and a checked device
    assert.equal(await at('/e/D01/lend', { site_code: 'S09', checked: '1' }), '/e/D01?done=nosite');
    assert.equal(await at('/e/D01/lend', { site_code: 'S01' }), '/e/D01?done=unchecked');
    assert.equal(await at('/e/D01/lend', { site_code: 'S01', checked: '1' }), '/e/D01?done=lent');
    assert.equal(await at('/e/D01/lend', { site_code: 'S02', checked: '1' }), '/e/D01?done=notready', 'not twice');
    let html = await (await get('/e/D01')).text();
    assert.ok(html.includes('With <a href="/s/S01">S01</a> Acme &lt;Family&gt;'));
    assert.ok(html.includes('mailto:dana@acme.org?subject=Your%20Nevio%20dermatoscope%20(D01)'));
    assert.ok((await (await get('/s/S01')).text()).includes('<a href="/e/D01">D01</a>'), 'on the site page too');
    html = await (await get('/equipment')).text();
    assert.match(html, /1 ready, 1 lent, 0 waiting for a check/);
    assert.ok(!html.includes('<li><a href="/s/S01">') && html.includes('<li><a href="/s/S02">'), 'lists the sites without one');

    // a lent one can't be set to ready by editing it; coming back, it waits for a check
    assert.equal(await at('/e/D01/update', { model: 'Scope', connects: 'phone', status: 'ready' }), '/e/D01?done=saved');
    assert.equal(DB.raw.prepare("SELECT status FROM equipment WHERE tag = 'D01'").get().status, 'lent');
    assert.equal(await at('/e/D01/return', { outcome: 'returned' }), '/e/D01?done=returned');
    assert.equal(await at('/e/D01/lend', { site_code: 'S02', checked: '1' }), '/e/D01?done=notready', 'not before a check');
    assert.equal(await at('/e/D01/update', { model: 'Scope', connects: 'phone', status: 'lent' }), '/e/D01?done=invalid');
    assert.equal(await at('/e/D01/update', { model: 'Scope', connects: 'phone', status: 'ready', serial: '=1+1' }), '/e/D01?done=saved');
    assert.deepEqual(DB.raw.prepare("SELECT event FROM equipment_log WHERE tag = 'D01' ORDER BY id").all().map(x => x.event), ['added', 'lent', 'returned', 'ready']);

    // the CSV, a forged post, an unknown tag
    const csv = await (await get('/equipment.csv')).text();
    assert.ok(csv.startsWith('tag,model,connects') && csv.includes(`"'=1+1"`));
    assert.equal((await post('/e/D02/lend', { site_code: 'S01', checked: '1' }, 'https://evil.example')).status, 403);
    assert.equal((await get('/e/D77')).status, 404);
    assert.equal((await post('/e/D77/lend', { site_code: 'S01', checked: '1' })).status, 404);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('drafted emails and app users', () => {
  assert.deepEqual(parseUsers('A@x.org; b@y.org,\n a@x.org bad @ z'), ['a@x.org', 'b@y.org']);
  const link = mailto('dana+pilot@acme.org', 'Hi & bye', 'Line one\nLine two?');
  assert.equal(link, 'mailto:dana%2Bpilot@acme.org?subject=Hi%20%26%20bye&body=Line%20one%0ALine%20two%3F');
  const t = templates({ organization: 'Acme' }, 'Dana');
  assert.equal(t.length, 3);
  for (const x of t) {
    assert.ok(!/\u2014/.test(x.body), 'no em dashes');
    assert.ok(encodeURIComponent(x.body).length < 1800, 'short enough for every mail app');
  }
});
