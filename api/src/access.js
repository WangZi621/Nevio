// Who may sign in to the pilot app, without anyone editing Cloudflare by hand.
//
// A pilot site has an invite code (made in the admin, shown once, stored only as a hash). A clinician at
// that site enters their work email and the code once on nevio.systems/signin.html; their email joins the
// site's app users. From then on Cloudflare Access signs them in with a one-time code by email, and
// before letting them in it asks this Worker (an Access "External Evaluation" rule on the Nevio pilot
// sites policy): is this email an app user of a site that isn't closed? The answer is signed with the
// key in EVAL_KEY, whose public half Access reads from /v1/access/keys.
//
//   POST /v1/join           the sign-in page's form: email + invite code, then on to the app
//   POST /v1/access/eval    Access asks about one signed-in email; we answer with a signed yes or no
//   GET  /v1/access/keys    the public key Access checks our answers with
//
// Since Dec 22, 2026 a clinician doesn't need a code: a pilot request from a clinic role at a work email
// domain (after Cloudflare's human check) joins the pilot app right away (grantAccess below). Personal
// email addresses and other roles wait for the team, who enroll them in the admin with one click. The app
// still asks for IRB approval and training before a real patient, and the sign-in still proves the
// person owns the email. AUTO_ACCESS "off" turns this off.
//
// Closing a site in the admin shuts all of its users out at their next sign-in, and someone the team
// removed, closed or declined is never let back in by filling in the form again.

import { BASE_HEADERS, EMAIL_RE, cleanLine, json } from './util.js';
import { parseUsers, insertSite } from './admin.js';

const ACCESS_DOMAIN_RE = /^[a-z0-9-]+\.cloudflareaccess\.com$/;
const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0/O, 1/I/L
export const INVITE_RE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/;
const MAX_FORM = 4096;

// ---- access given with a pilot request ----
export const CLINIC_ROLES = ['Physician', 'Nurse practitioner', 'Physician assistant', 'Nurse', 'Practice manager', 'Medical director'];
// Mail services anyone can open an address at: these requests are checked by a person first.
export const PERSONAL_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'rocketmail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com', 'gmx.us', 'mail.com', 'zoho.com', 'yandex.com', 'fastmail.com', 'hey.com', 'tutanota.com',
  'comcast.net', 'verizon.net', 'att.net', 'sbcglobal.net', 'bellsouth.net', 'cox.net', 'charter.net', 'qq.com', '163.com', '126.com', 'mailinator.com', 'guerrillamail.com', 'yopmail.com', '10minutemail.com']);
const same = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// Returns { site } when the person can sign in to the app now, else { why } ('off', 'role',
// 'personal_email', 'team' for someone the team handles by hand, or 'limit').
export async function grantAccess(env, d, signupId) {
  const email = d.email.toLowerCase();
  const domain = email.slice(email.lastIndexOf('@') + 1);
  const { results: sites } = await env.DB.prepare('SELECT code, clinic, contact_email, status, app_users FROM sites').all();
  const mine = sites.filter(s => parseUsers(s.app_users).includes(email));
  if (mine.some(s => s.status === 'closed')) return { why: 'team' };
  if (mine.length) return { site: mine[0].code };
  if (String(env.AUTO_ACCESS || '') !== 'on' || !env.TURNSTILE_SECRET) return { why: 'off' };
  if (!CLINIC_ROLES.includes(d.role)) return { why: 'role' };
  if (PERSONAL_DOMAINS.has(domain)) return { why: 'personal_email' };
  // an earlier request the team declined, or enrolled and then removed: their call stays
  // (any letter case, and the same-day request itself counts: it may be the one the team declined)
  const before = await env.DB.prepare("SELECT id FROM signups WHERE lower(email) = ?1 AND (status = 'declined' OR site_code != '') LIMIT 1").bind(email).first();
  if (before) return { why: 'team' };

  // at most AUTO_ACCESS_PER_DAY new people a day, so a flood can't open the app to hundreds
  const day = Math.floor(Date.now() / 86400000);
  const row = await env.DB.prepare(
    'INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count'
  ).bind(`auto-access|${day}`, day * 24).first();
  if (row && row.count > Number(env.AUTO_ACCESS_PER_DAY || 10)) return { why: 'limit' };

  // a colleague (same work domain, same clinic name) joins the clinic's site; anyone else starts one
  const site = sites.find(s => s.status !== 'closed' && same(s.clinic) === same(d.organization)
    && [s.contact_email, ...parseUsers(s.app_users)].some(u => String(u).toLowerCase().endsWith(`@${domain}`)) && parseUsers(s.app_users).length < 50);
  if (site) {
    await env.DB.prepare('UPDATE sites SET app_users = ?1, updated_at = ?2 WHERE code = ?3').bind([...parseUsers(site.app_users), email].join('\n'), new Date().toISOString(), site.code).run();
    return { site: site.code };
  }
  const code = await insertSite(env, { signup_id: signupId || '', clinic: d.organization, contact_name: d.name, contact_email: email });
  return code ? { site: code } : { why: 'limit' };
}

// ---- invite codes ----
export function makeInvite() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const s = [...bytes].map(b => INVITE_ALPHABET[b % INVITE_ALPHABET.length]).join('');
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}
export const normalizeInvite = v => String(v || '').toUpperCase().replace(/[\s-]+/g, '');
export async function hashInvite(code) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`nevio-invite|${normalizeInvite(code)}`));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---- POST /v1/join ----
export async function join(request, env, ip, rateKey) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return json({ ok: false, error: 'origin' }, 403);
  const back = hash => new Response(null, { status: 303, headers: { ...BASE_HEADERS, Location: `${origin}/signin.html#${hash}` } });

  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX_FORM) return back('join-bad');
  const raw = await request.text();
  if (raw.length > MAX_FORM) return back('join-bad');
  const form = new URLSearchParams(raw);
  if ((form.get('nv_trap') || '') !== '') return back('join-bad');

  const email = cleanLine(form.get('email') || '').toLowerCase();
  const invite = normalizeInvite(form.get('invite'));
  if (!email || email.length > 160 || !EMAIL_RE.test(email) || !INVITE_RE.test(invite)) return back('join-bad');

  // at most JOIN_LIMIT_PER_HOUR tries an hour from one network address: invite codes can't be guessed
  const hour = Math.floor(Date.now() / 3600000);
  const row = await env.DB.prepare(
    'INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count'
  ).bind(await rateKey(`join|${ip}|${hour}`), hour).first();
  if (row && row.count > Number(env.JOIN_LIMIT_PER_HOUR || 10)) return back('join-wait');

  const site = await env.DB.prepare("SELECT code, app_users FROM sites WHERE instr(invite_hash, ?1) > 0 AND status != 'closed'").bind(await hashInvite(invite)).first();
  if (!site) return back('join-bad');
  const users = parseUsers(site.app_users);
  if (!users.includes(email)) {
    if (users.length >= 50) return back('join-full');
    users.push(email);
    await env.DB.prepare('UPDATE sites SET app_users = ?1, updated_at = ?2 WHERE code = ?3').bind(users.join('\n'), new Date().toISOString(), site.code).run();
  }
  // On to the app: Access asks for the email and sends a one-time code; the app fills in the site code.
  return new Response(null, { status: 303, headers: { ...BASE_HEADERS, Location: `${origin}/app/?site=${encodeURIComponent(site.code)}` } });
}

// ---- POST /v1/access/eval ----
const certs = { at: 0, keys: null };
export function resetCerts() { certs.at = 0; certs.keys = null; }

async function verifyFromAccess(token, env, fetchImpl) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const header = JSON.parse(b64urlText(parts[0]));
  const payload = JSON.parse(b64urlText(parts[1]));
  if (header.alg !== 'RS256' || !header.kid) return null;
  if (!certs.keys || Date.now() - certs.at > 3600000 || !certs.keys.some(k => k.kid === header.kid)) {
    const r = await fetchImpl(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
    if (!r.ok) return null;
    certs.keys = (await r.json()).keys || [];
    certs.at = Date.now();
  }
  const jwk = certs.keys.find(k => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!good) return null;
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < now) return null;
  if (payload.iss && payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
  return payload;
}

export async function evaluate(request, env, fetchImpl = fetch) {
  if (!env.EVAL_KEY || !ACCESS_DOMAIN_RE.test(String(env.ACCESS_TEAM_DOMAIN || ''))) return json({ ok: false, error: 'not_found' }, 404);
  const now = Math.floor(Date.now() / 1000);
  let claims = null;
  try { const body = await request.json(); claims = await verifyFromAccess(body && body.token, env, fetchImpl); } catch { claims = null; }
  if (!claims) return json({ ok: false, error: 'forbidden' }, 403);
  const email = String((claims.identity && claims.identity.email) || claims.email || '').trim().toLowerCase();
  let allowed = false;
  if (email && EMAIL_RE.test(email)) {
    const { results } = await env.DB.prepare("SELECT app_users FROM sites WHERE status != 'closed'").all();
    allowed = results.some(r => parseUsers(r.app_users).includes(email));
  }
  const token = await sign(env, { success: allowed, iat: now, exp: now + 60, nonce: claims.nonce });
  return new Response(JSON.stringify({ token }), { headers: { ...BASE_HEADERS, 'Content-Type': 'application/json' } });
}

// ---- GET /v1/access/keys ----
export async function keys(env) {
  if (!env.EVAL_KEY) return json({ ok: false, error: 'not_found' }, 404);
  const k = JSON.parse(env.EVAL_KEY);
  return new Response(JSON.stringify({ keys: [{ kty: 'RSA', n: k.n, e: k.e, alg: 'RS256', use: 'sig', kid: k.kid }] }), {
    headers: { ...BASE_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}

async function sign(env, payload) {
  const k = JSON.parse(env.EVAL_KEY);
  const priv = await crypto.subtle.importKey('jwk', { kty: k.kty, n: k.n, e: k.e, d: k.d, p: k.p, q: k.q, dp: k.dp, dq: k.dq, qi: k.qi, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const body = `${enc({ alg: 'RS256', kid: k.kid, typ: 'JWT' })}.${enc(payload)}`;
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', priv, new TextEncoder().encode(body)));
  return `${body}.${b64url(sig)}`;
}

function b64url(bytes) { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function b64urlBytes(s) { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); }
function b64urlText(s) { return new TextDecoder().decode(b64urlBytes(s)); }
