// Nevio signup API: a Cloudflare Worker that stores pilot requests from the website in D1.
// The same code runs as two Workers sharing one database:
//
//   nevio-api (public)                     nevio-admin (MODE=admin, behind Cloudflare Access)
//   POST /v1/signup  a pilot request       the team's pilot pipeline: requests, replies, pilot sites
//   GET  /v1/health  liveness check        (routes in admin.js)
//
// The public Worker has no admin routes at all, and the admin Worker takes no signups, so turning on
// Cloudflare Access for the whole admin Worker never puts a sign-in in front of the public form.
//
// Everything a visitor sends is validated here again, whatever the page already checked:
// the page is not trusted. No patient information is collected or accepted.

import { BASE_HEADERS, EMAIL_RE, cleanLine, cleanText, json, toCsv as csvOf } from './util.js';
import { adminRoute, SIGNUP_COLS } from './admin.js';
import { join, evaluate, keys, grantAccess } from './access.js';

export { cleanLine, cleanText, EMAIL_RE };
export const toCsv = rows => csvOf(rows, SIGNUP_COLS);
export const ROLES = ['Physician', 'Nurse practitioner', 'Physician assistant', 'Nurse', 'Practice manager', 'Medical director', 'Researcher', 'Other'];
export const LIMITS = { name: 120, role: 60, organization: 160, email: 160, location: 120, message: 2000 };
const MAX_BODY = 16 * 1024;
const ACCESS_DOMAIN_RE = /^[a-z0-9-]+\.cloudflareaccess\.com$/;

export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (err) {
      console.error('unhandled', err && err.message);
      return json({ ok: false, error: 'server' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(purge(env));
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname === '/v1/health') return request.method === 'GET' ? json({ ok: true }) : json({ ok: false, error: 'method' }, 405);
  if (env.MODE === 'admin') return admin(request, env, url);
  // pilot app sign-in: joining with an invite code, and Access asking who may come in (access.js)
  if (url.pathname === '/v1/join') {
    if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
    return join(request, env, request.headers.get('CF-Connecting-IP') || '', msg => hmacHex(env.IP_SALT || 'nevio-local-dev-salt', msg));
  }
  if (url.pathname === '/v1/access/eval') return request.method === 'POST' ? evaluate(request, env) : json({ ok: false, error: 'method' }, 405);
  if (url.pathname === '/v1/access/keys') return request.method === 'GET' ? keys(env) : json({ ok: false, error: 'method' }, 405);
  if (url.pathname === '/v1/signup') {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: cors ? 204 : 403, headers: { ...BASE_HEADERS, ...(cors || {}) } });
    if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405, cors);
    if (!cors) return json({ ok: false, error: 'origin' }, 403);
    return signup(request, env, ctx, cors);
  }
  return json({ ok: false, error: 'not_found' }, 404);
}

// ---- CORS: only the site's own origins may send signups from a browser ----
export function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
}
function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin || !allowedOrigins(env).includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

// ---- cleaning and validation (mirrors the page, but this is the one that counts) ----

export function validate(body) {
  const bad = [];
  const out = {};
  for (const k of ['name', 'role', 'organization', 'email', 'location', 'message']) {
    const raw = body[k];
    if (raw !== undefined && raw !== null && typeof raw !== 'string') { bad.push(k); continue; }
    const v = k === 'message' ? cleanText(raw ?? '') : cleanLine(raw ?? '');
    if (v.length > LIMITS[k]) { bad.push(k); continue; }
    out[k] = v;
  }
  for (const k of ['name', 'organization', 'location']) if (!out[k] && !bad.includes(k)) bad.push(k);
  if (out.role !== undefined && !ROLES.includes(out.role) && !bad.includes('role')) bad.push('role');
  if (out.email !== undefined && !EMAIL_RE.test(out.email) && !bad.includes('email')) bad.push('email');
  if (body.consent_contact !== true) bad.push('consent_contact');
  if (body.consent_updates !== undefined && typeof body.consent_updates !== 'boolean') bad.push('consent_updates');
  out.consent_updates = body.consent_updates === true;
  return { ok: bad.length === 0, bad, data: out };
}

// ---- POST /v1/signup ----
async function signup(request, env, ctx, cors) {
  const type = request.headers.get('Content-Type') || '';
  if (!type.toLowerCase().startsWith('application/json')) return json({ ok: false, error: 'content_type' }, 415, cors);
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX_BODY) return json({ ok: false, error: 'too_large' }, 413, cors);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ ok: false, error: 'too_large' }, 413, cors);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'json' }, 400, cors); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ ok: false, error: 'json' }, 400, cors);

  // the hidden trap field: answer like a success, store nothing
  if (typeof body.nv_trap === 'string' && body.nv_trap !== '') return json({ ok: true }, 201, cors);

  const v = validate(body);
  if (!v.ok) return json({ ok: false, error: 'invalid', fields: v.bad }, 400, cors);

  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (env.TURNSTILE_SECRET) {
    const passed = await verifyTurnstile(env, body.turnstile, ip);
    if (passed === 'unavailable') return json({ ok: false, error: 'verification_unavailable' }, 503, cors);
    if (!passed) return json({ ok: false, error: 'verification' }, 400, cors);
  }

  // at most RATE_LIMIT_PER_HOUR requests an hour from one network address
  const hour = Math.floor(Date.now() / 3600000);
  const key = await hmacHex(env.IP_SALT || 'nevio-local-dev-salt', `${ip}|${hour}`);
  const row = await env.DB.prepare(
    'INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count'
  ).bind(key, hour).first();
  const limit = Number(env.RATE_LIMIT_PER_HOUR || 5);
  if (row && row.count > limit) return json({ ok: false, error: 'rate_limited' }, 429, { ...cors, 'Retry-After': '3600' });

  // the same email within a day: already have it, don't store twice
  const d = v.data;
  const since = new Date(Date.now() - 86400000).toISOString();
  const dup = await env.DB.prepare('SELECT id FROM signups WHERE email = ?1 AND created_at > ?2 LIMIT 1').bind(d.email, since).first();
  if (dup) {
    const again = await grantAccess(env, d, dup.id);
    await linkSite(env, dup.id, again);
    return json(answer(again), 201, cors);
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO signups (id, created_at, name, role, organization, email, location, message, consent_contact, consent_updates, policy_version, source)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, ?10, ?11)`
  ).bind(id, createdAt, d.name, d.role, d.organization, d.email, d.location, d.message, d.consent_updates ? 1 : 0, String(env.POLICY_VERSION || ''), request.headers.get('Origin') || '').run();

  // the request is stored either way: if giving access fails, the team does it by hand
  let access = { why: 'team' };
  try { access = await grantAccess(env, d, id); await linkSite(env, id, access); } catch (err) { console.error('access error', err && err.message); }

  if (env.NOTIFY_EMAIL && (env.TEAM_MAIL || env.RESEND_API_KEY)) ctx.waitUntil(notify(env, d, createdAt, access));
  return json(answer(access), 201, cors);
}

// what the page is told: whether the person can open the app now, and if not, the reason it can explain
const answer = a => (a.site ? { ok: true, access: true, site: a.site } : { ok: true, access: false, why: a.why === 'personal_email' || a.why === 'role' ? a.why : 'team' });

// the request keeps its stage (the team still replies); it only records which site the person joined
async function linkSite(env, id, a) {
  if (!a.site) return;
  await env.DB.prepare("UPDATE signups SET site_code = ?1, updated_at = ?2 WHERE id = ?3 AND site_code = ''").bind(a.site, new Date().toISOString(), id).run();
}

async function verifyTurnstile(env, token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  let res;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    res = await r.json();
  } catch {
    return 'unavailable';
  }
  // Cloudflare must accept the token, it must have been issued on one of our own sites (dummy test
  // tokens report "example.com", so they never pass here), and for our form's action.
  const hosts = allowedOrigins(env).map(o => { try { return new URL(o).hostname; } catch { return ''; } });
  const why = !res || res.success !== true ? 'rejected'
    : !res.hostname || !hosts.includes(res.hostname) ? 'hostname'
    : env.TURNSTILE_ACTION && res.action !== env.TURNSTILE_ACTION ? 'action' : '';
  if (why) {
    console.warn('turnstile failed', why, JSON.stringify({ codes: res && res['error-codes'], hostname: res && res.hostname, action: res && res.action }));
    return false;
  }
  return true;
}

async function notify(env, d, createdAt, access = {}) {
  const note = access.site ? `Pilot app access: given automatically (site ${access.site}). To take it back, remove the email or close the site in the admin.`
    : `Pilot app access: not given${access.why === 'personal_email' ? ' (personal email address)' : access.why === 'role' ? ' (not a clinic role)' : ''}. To give it, open the request in the admin and press Enroll.`;
  const text = [
    'New Nevio pilot request', '', note, '',
    `Name: ${d.name}`, `Role: ${d.role}`, `Clinic or organization: ${d.organization}`,
    `Email: ${d.email}`, `City and state: ${d.location}`, `Updates: ${d.consent_updates ? 'yes' : 'no'}`,
    `Received: ${createdAt}`, '', d.message || '(no message)',
  ].join('\n');
  const subject = `Nevio pilot request: ${d.organization}`.slice(0, 200);
  // Cloudflare Email Routing (the TEAM_MAIL binding) sends to the team's verified inbox; no key needed.
  if (env.TEAM_MAIL) {
    try {
      const { EmailMessage } = await import('cloudflare:email');
      const from = String(env.NOTIFY_FROM || 'Nevio signups <signups@nevio.systems>');
      const fromAddr = (from.match(/<([^>]+)>/) || [, from])[1];
      await env.TEAM_MAIL.send(new EmailMessage(fromAddr, env.NOTIFY_EMAIL, mimeMessage({ from, to: env.NOTIFY_EMAIL, replyTo: d.email, subject, text, domain: fromAddr.split('@')[1] || 'nevio.systems' })));
    } catch (err) {
      console.error('notify error', err && err.message);
    }
    return;
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.NOTIFY_FROM || 'Nevio signups <onboarding@resend.dev>',
        to: [env.NOTIFY_EMAIL],
        reply_to: d.email,
        subject,
        text,
      }),
    });
    if (!r.ok) console.error('notify failed', r.status);
  } catch (err) {
    console.error('notify error', err && err.message);
  }
}

// ---- the team's view: Cloudflare Access signs people in, and the Worker checks the token itself ----
async function admin(request, env, url) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !ACCESS_DOMAIN_RE.test(env.ACCESS_TEAM_DOMAIN)) return json({ ok: false, error: 'not_found' }, 404);
  if (url.pathname === '/v1/signup') return json({ ok: false, error: 'not_found' }, 404);
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return json({ ok: false, error: 'sign_in_required' }, 401);
  let who;
  try { who = await verifyAccessJwt(token, env); } catch { who = null; }
  if (!who) return json({ ok: false, error: 'forbidden' }, 403);
  return adminRoute(request, env, url, who.email);
}

const jwks = { at: 0, keys: null };
export async function verifyAccessJwt(token, env, fetchImpl = fetch) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const header = JSON.parse(b64urlText(parts[0]));
  const payload = JSON.parse(b64urlText(parts[1]));
  if (header.alg !== 'RS256' || !header.kid) return null;
  if (!jwks.keys || Date.now() - jwks.at > 3600000) {
    const r = await fetchImpl(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
    if (!r.ok) return null;
    jwks.keys = (await r.json()).keys || [];
    jwks.at = Date.now();
  }
  const jwk = jwks.keys.find(k => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!good) return null;
  const now = Math.floor(Date.now() / 1000);
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) return null;
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
  if (typeof payload.exp !== 'number' || payload.exp < now) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > now + 60) return null;
  return payload;
}
export function resetJwksCache() { jwks.at = 0; jwks.keys = null; }

// ---- nightly: delete signups past the retention period and old rate-limit rows ----
export async function purge(env) {
  const days = Math.max(30, Number(env.RETENTION_DAYS || 730));
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  await env.DB.prepare('DELETE FROM signups WHERE created_at < ?1').bind(cutoff).run();
  // closed pilot sites, two years after they closed (the study-record period in 21 CFR 812.140)
  const closedCutoff = new Date(Date.now() - 730 * 86400000).toISOString();
  await env.DB.prepare("DELETE FROM sites WHERE status = 'closed' AND closed_at != '' AND closed_at < ?1").bind(closedCutoff).run();
  // sites that never started (no ethics approval, never set active) go when their request would
  await env.DB.prepare("DELETE FROM sites WHERE status = 'setup' AND study_ref = '' AND updated_at != '' AND updated_at < ?1").bind(cutoff).run();
  await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?1').bind(Math.floor(Date.now() / 3600000) - 24).run();
}

// A plain-text email, base64 bodied so any characters survive. Every header value is a cleaned single
// line (cleanLine strips line breaks), so nothing a visitor types can add a header.
export function mimeMessage({ from, to, replyTo, subject, text, domain, now = new Date() }) {
  const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const word = s => (/^[\x20-\x7E]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
  const one = s => cleanLine(String(s || ''));
  const lines = [
    `From: ${one(from)}`, `To: ${one(to)}`,
    ...(replyTo && /^[^\s<>,;"()]+@[^\s<>,;"()]+$/.test(replyTo) ? [`Reply-To: ${one(replyTo)}`] : []),
    `Subject: ${word(one(subject))}`, `Date: ${now.toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${one(domain)}>`, 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '',
    b64(String(text)).replace(/.{76}/g, '$&\r\n'), '',
  ];
  return lines.join('\r\n');
}

// ---- helpers ----
async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function b64urlBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}
function b64urlText(s) { return new TextDecoder().decode(b64urlBytes(s)); }
