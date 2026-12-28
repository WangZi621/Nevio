// Pilot-app sign-in without hand-editing Cloudflare: a site gets an invite code in the admin, a clinician
// joins with it, and Access's External Evaluation check lets in exactly the app users of open sites.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { resetJwksCache } from '../src/index.js';
import { resetCerts, normalizeInvite, INVITE_RE } from '../src/access.js';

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
const ctx = { waitUntil() {} };
const SITE = 'https://nevio.systems', ADMIN = 'https://admin.example';

async function rsa() {
  const k = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  return k;
}
async function jwt(key, kid, payload) {
  const h = b64url(JSON.stringify({ alg: 'RS256', kid }));
  const p = b64url(JSON.stringify(payload));
  const sig = b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${h}.${p}`))));
  return `${h}.${p}.${sig}`;
}

async function setup() {
  const access = await rsa();                       // Cloudflare Access's signing key
  const ours = await rsa();                         // EVAL_KEY
  const accessJwk = { ...(await crypto.subtle.exportKey('jwk', access.publicKey)), kid: 'cf1' };
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [accessJwk] }));
  resetJwksCache(); resetCerts();
  const DB = d1();
  const EVAL_KEY = JSON.stringify({ ...(await crypto.subtle.exportKey('jwk', ours.privateKey)), kid: 'nevio-eval-1' });
  const pub = { MODE: 'public', DB, ALLOWED_ORIGINS: SITE, IP_SALT: 's', ACCESS_TEAM_DOMAIN: 't.cloudflareaccess.com', EVAL_KEY, JOIN_LIMIT_PER_HOUR: '4' };
  const adm = { MODE: 'admin', DB, ACCESS_TEAM_DOMAIN: 't.cloudflareaccess.com', ACCESS_AUD: 'aud-1' };
  const now = Math.floor(Date.now() / 1000);
  const teamToken = await jwt(access.privateKey, 'cf1', { aud: ['aud-1'], iss: 'https://t.cloudflareaccess.com', exp: now + 600, email: 'team@nevio.example' });
  const admin = (path, fields) => worker.fetch(new Request(`${ADMIN}${path}`, fields ? {
    method: 'POST', redirect: 'manual', headers: { 'Cf-Access-Jwt-Assertion': teamToken, 'Content-Type': 'application/x-www-form-urlencoded', Origin: ADMIN }, body: new URLSearchParams(fields).toString(),
  } : { headers: { 'Cf-Access-Jwt-Assertion': teamToken } }), adm, ctx);
  const joinAs = (fields, ip = '1.2.3.4', origin = SITE) => worker.fetch(new Request('https://api.example/v1/join', {
    method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': ip, ...(origin ? { Origin: origin } : {}) }, body: new URLSearchParams(fields).toString(),
  }), pub, ctx);
  // Access asks about one email; returns the decoded, verified answer
  const ask = async (email, { nonce = 'n-' + Math.random(), signer = access.privateKey, kid = 'cf1', exp = now + 60 } = {}) => {
    const token = await jwt(signer, kid, { iss: 'https://t.cloudflareaccess.com', exp, nonce, identity: { email } });
    const res = await worker.fetch(new Request('https://api.example/v1/access/eval', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }), pub, ctx);
    if (res.status !== 200) return { status: res.status };
    const out = (await res.json()).token.split('.');
    const keysRes = await worker.fetch(new Request('https://api.example/v1/access/keys'), pub, ctx);
    const pk = (await keysRes.json()).keys[0];
    assert.equal(pk.kid, 'nevio-eval-1'); assert.equal(pk.d, undefined, 'never publishes the private part');
    const key = await crypto.subtle.importKey('jwk', pk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, Buffer.from(out[2], 'base64url'), new TextEncoder().encode(`${out[0]}.${out[1]}`));
    assert.ok(ok, 'answer is signed with EVAL_KEY');
    const body = JSON.parse(Buffer.from(out[1], 'base64url').toString());
    assert.equal(body.nonce, nonce, 'nonce echoed');
    assert.ok(body.exp > now);
    return { status: 200, success: body.success };
  };
  return { DB, admin, joinAs, ask };
}

test('invite codes: format and forgiving input', () => {
  assert.ok(INVITE_RE.test(normalizeInvite('ab2cd-ef3gh')));
  assert.ok(INVITE_RE.test(normalizeInvite(' AB2CD EF3GH ')));
  assert.ok(!INVITE_RE.test(normalizeInvite('AB2CD-EF3G')));
  assert.ok(!INVITE_RE.test(normalizeInvite('AB0CD-EF1GH')), 'no 0 or 1 in codes');
});

test('add a site, make an invite, clinicians join, Access lets in exactly them', async () => {
  const realFetch = globalThis.fetch;
  try {
    const { DB, admin, joinAs, ask } = await setup();

    // a site for a clinic that never used the website form
    let res = await admin('/sites/new', { clinic: 'Acme <Family> Medicine', contact_name: 'Dana Lee', contact_email: 'Dana@Acme.org' });
    assert.equal(res.status, 303);
    assert.match(res.headers.get('location'), /^\/s\/S01\?done=added/);
    let html = await (await admin('/s/S01')).text();
    assert.ok(html.includes('Acme &lt;Family&gt; Medicine'), 'escaped');
    assert.ok(html.includes('Make an invite code'));

    // the invite is shown once and only its hash is stored
    res = await admin('/s/S01/invite', {});
    assert.equal(res.status, 200);
    html = await res.text();
    const code = html.match(/<b class="code">([A-Z0-9-]{11})<\/b>/)[1];
    assert.ok(html.includes('nevio.systems/signin.html') && html.includes(code));
    const row = DB.raw.prepare('SELECT invite_hash, app_users FROM sites WHERE code = ?').get('S01');
    assert.match(row.invite_hash, /^[0-9a-f]{64}$/);
    assert.ok(!row.invite_hash.includes(code.replace('-', '')));
    assert.equal(row.app_users, 'dana@acme.org', 'the contact is an app user from the start');

    // before joining, Sam is refused; Dana (the contact) is let in
    assert.equal((await ask('sam@acme.org')).success, false);
    assert.equal((await ask('dana@acme.org')).success, true);

    // Sam joins with the code (typed loosely) and lands in the app with the site code filled in
    res = await joinAs({ email: ' Sam@Acme.org ', invite: code.toLowerCase().replace('-', ' ') });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), 'https://nevio.systems/app/?site=S01');
    assert.equal((await ask('sam@acme.org')).success, true);
    assert.equal((await ask('SAM@acme.org')).success, true, 'case does not matter');
    // joining twice adds nobody twice
    await joinAs({ email: 'sam@acme.org', invite: code });
    assert.equal(DB.raw.prepare('SELECT app_users FROM sites').get().app_users, 'dana@acme.org\nsam@acme.org');

    // wrong codes, bad emails, the trap field and other sites' pages all go back to the sign-in page
    for (const f of [{ email: 'eve@x.org', invite: 'AAAAA-BBBBB' }, { email: 'not-an-email', invite: code }, { email: 'eve@x.org', invite: code, nv_trap: 'x' }]) {
      res = await joinAs(f, '9.9.9.' + Math.floor(Math.random() * 200));
      assert.equal(res.status, 303);
      assert.equal(res.headers.get('location'), 'https://nevio.systems/signin.html#join-bad');
    }
    res = await joinAs({ email: 'eve@x.org', invite: code }, '1.1.1.1', 'https://evil.example');
    assert.equal(res.status, 403);
    assert.equal((await ask('eve@x.org')).success, false);

    // guessing is rate limited per network address
    for (let i = 0; i < 4; i++) await joinAs({ email: 'eve@x.org', invite: 'AAAAA-BBBB' + 'C' }, '5.5.5.5');
    res = await joinAs({ email: 'eve@x.org', invite: code }, '5.5.5.5');
    assert.equal(res.headers.get('location'), 'https://nevio.systems/signin.html#join-wait');
    assert.equal((await ask('eve@x.org')).success, false, 'even the right code waits once limited');

    // a new code stops the old one
    html = await (await admin('/s/S01/invite', {})).text();
    const code2 = html.match(/<b class="code">([A-Z0-9-]{11})<\/b>/)[1];
    assert.notEqual(code2, code);
    res = await joinAs({ email: 'kim@acme.org', invite: code }, '7.7.7.7');
    assert.equal(res.headers.get('location'), 'https://nevio.systems/signin.html#join-bad');
    res = await joinAs({ email: 'kim@acme.org', invite: code2 }, '7.7.7.7');
    assert.equal(res.headers.get('location'), 'https://nevio.systems/app/?site=S01');

    // removing someone in the admin, and closing the site, shut them out
    await admin('/s/S01/update', { status: 'setup', study_ref: '', app_users: 'dana@acme.org\nkim@acme.org', notes: '' });
    assert.equal((await ask('sam@acme.org')).success, false);
    assert.equal((await ask('kim@acme.org')).success, true);
    await admin('/s/S01/update', { status: 'closed', study_ref: '', app_users: 'dana@acme.org\nkim@acme.org', notes: '' });
    assert.equal((await ask('kim@acme.org')).success, false);
    res = await joinAs({ email: 'lee@acme.org', invite: code2 }, '8.8.8.8');
    assert.equal(res.headers.get('location'), 'https://nevio.systems/signin.html#join-bad', 'a closed site takes nobody new');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('the sign-in check refuses anything Access did not sign', async () => {
  const realFetch = globalThis.fetch;
  try {
    const { admin, ask } = await setup();
    await admin('/sites/new', { clinic: 'Acme', contact_email: 'dana@acme.org' });
    const forger = await rsa();
    assert.equal((await ask('dana@acme.org', { signer: forger.privateKey })).status, 403, 'wrong key');
    assert.equal((await ask('dana@acme.org', { kid: 'other' })).status, 403, 'unknown key id');
    assert.equal((await ask('dana@acme.org', { exp: Math.floor(Date.now() / 1000) - 5 })).status, 403, 'expired');
    assert.equal((await ask('dana@acme.org')).success, true);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---- access given with a pilot request ----
async function applicant() {
  const env = await setup();
  const certFetch = globalThis.fetch;
  // Cloudflare's human check passes; Access's certs answer as before
  globalThis.fetch = async (url, init) => String(url).includes('siteverify')
    ? new Response(JSON.stringify({ success: true, hostname: 'nevio.systems', action: 'pilot' }))
    : certFetch(url, init);
  const pub = { MODE: 'public', DB: env.DB, ALLOWED_ORIGINS: SITE, IP_SALT: 's', TURNSTILE_SECRET: 't', TURNSTILE_ACTION: 'pilot', AUTO_ACCESS: 'on', AUTO_ACCESS_PER_DAY: '4', RATE_LIMIT_PER_HOUR: '100', POLICY_VERSION: '2026-12-22' };
  let n = 0;
  const apply = async (over = {}, extra = {}) => {
    const body = { name: 'Dana Test', role: 'Physician', organization: 'Test Family Medicine', email: 'dana@testclinic.org', location: 'Exton, PA', consent_contact: true, turnstile: 'x', ...over };
    const res = await worker.fetch(new Request('https://api.example/v1/signup', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: SITE, 'CF-Connecting-IP': `10.0.0.${++n}` }, body: JSON.stringify(body) }), { ...pub, ...extra }, ctx);
    return { status: res.status, ...(await res.json()) };
  };
  return { ...env, apply };
}
const sites = DB => DB.raw.prepare('SELECT code, clinic, app_users, status FROM sites ORDER BY code').all();

test('a clinician with a work email gets the app at once; a colleague joins the same site', async () => {
  const { DB, apply, ask } = await applicant();
  assert.deepEqual(await apply(), { status: 201, ok: true, access: true, site: 'S01' });
  assert.equal((await ask('dana@testclinic.org')).success, true);
  const colleague = await apply({ name: 'Sam', role: 'Nurse', email: 'Sam@TestClinic.org', organization: 'test family medicine' });
  assert.equal(colleague.site, 'S01');
  assert.equal(sites(DB).length, 1);
  // the same clinic name from another domain is its own site, not theirs
  assert.equal((await apply({ email: 'kim@otherplace.org' })).site, 'S02');
  // the request stays New for the team to answer, and remembers its site
  const row = DB.raw.prepare("SELECT status, site_code FROM signups WHERE email = 'dana@testclinic.org'").get();
  assert.deepEqual({ ...row }, { status: 'new', site_code: 'S01' });
  // sending again the same day still says they're in, and stores nothing new
  assert.equal((await apply()).site, 'S01');
  assert.equal(DB.raw.prepare('SELECT COUNT(*) AS n FROM signups').get().n, 3);
});

test('personal addresses, other roles, a flood, or the switch off wait for the team', async () => {
  const { DB, apply, ask } = await applicant();
  assert.deepEqual(await apply({ email: 'someone@gmail.com' }), { status: 201, ok: true, access: false, why: 'personal_email' });
  assert.deepEqual(await apply({ email: 'r@lab.edu', role: 'Researcher' }), { status: 201, ok: true, access: false, why: 'role' });
  assert.equal((await apply({ email: 'off@clinic.org' }, { AUTO_ACCESS: 'off' })).access, false);
  assert.equal((await apply({ email: 'nocheck@clinic.org' }, { TURNSTILE_SECRET: '' })).access, false, 'never without the human check');
  assert.equal(sites(DB).length, 0);
  assert.equal((await ask('someone@gmail.com')).success, false);
  for (let i = 1; i <= 4; i++) assert.equal((await apply({ email: `a@clinic${i}.org`, organization: `Clinic ${i}` })).access, true);
  assert.deepEqual(await apply({ email: 'a@clinic5.org', organization: 'Clinic 5' }), { status: 201, ok: true, access: false, why: 'team' });
});

test('someone the team removed or shut out does not get back in by applying again', async () => {
  const { DB, apply, ask, admin } = await applicant();
  await apply();
  DB.raw.prepare("UPDATE sites SET app_users = ''").run();                                  // removed in the admin
  DB.raw.prepare("UPDATE signups SET created_at = '2026-01-01T00:00:00.000Z'").run();       // a later day
  assert.equal((await apply()).access, false);
  assert.equal((await ask('dana@testclinic.org')).success, false);
  DB.raw.prepare("UPDATE sites SET app_users = 'dana@testclinic.org', status = 'closed'").run();
  assert.equal((await apply()).access, false, 'a closed site stays closed');
  assert.equal((await ask('dana@testclinic.org')).success, false);
});

test('removed the same day, or applying again in other letter case, still stays out', async () => {
  const { DB, apply } = await applicant();
  await apply();
  DB.raw.prepare("UPDATE sites SET app_users = ''").run();                       // removed in the admin, same day
  assert.equal((await apply()).access, false, 'the same-day request counts too');
  assert.equal((await apply({ email: 'Dana@TestClinic.org' })).access, false, 'letter case is no way back in');
  DB.raw.prepare("UPDATE signups SET status = 'declined', site_code = ''").run();  // declined instead
  assert.equal((await apply()).access, false);
});

test('deleting a request takes its email off a site that never started', async () => {
  const { DB, apply, admin } = await applicant();
  await apply();
  const id = DB.raw.prepare('SELECT id FROM signups').get().id;
  await admin(`/r/${id}/delete`, {});
  assert.equal(sites(DB).length, 0);
});

test('two invite codes can both work for one site', async () => {
  const { DB, admin, joinAs } = await setup();
  await admin('/sites/new', { clinic: 'Two Codes', contact_email: '' });
  const { hashInvite } = await import('../src/access.js');
  DB.raw.prepare('UPDATE sites SET invite_hash = ? WHERE code = ?').run(`${await hashInvite('ABCDE-FGH23')}\n${await hashInvite('JKMNP-QRS45')}`, 'S01');
  for (const [i, code] of ['ABCDE-FGH23', 'jkmnp qrs45'].entries()) {
    const res = await joinAs({ email: `p${i}@clinic.org`, invite: code }, `9.9.9.${i}`);
    assert.equal(res.headers.get('Location'), `${SITE}/app/?site=S01`);
  }
  const bad = await joinAs({ email: 'x@clinic.org', invite: 'ZZZZZ-ZZZZZ' }, '9.9.9.9');
  assert.match(bad.headers.get('Location'), /#join-bad$/);
});
