// Keeps the Turnstile widget's hostnames in step with ALLOWED_ORIGINS in wrangler.jsonc, so the bot
// check works on every site the API accepts. Run by the deploy workflow; needs CLOUDFLARE_API_TOKEN
// (with Turnstile Edit) and CLOUDFLARE_ACCOUNT_ID. Never fails the deploy: it warns instead.
import { readFileSync } from 'node:fs';

const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const warn = msg => { console.log(`::warning::Turnstile hostnames not updated: ${msg}`); process.exit(0); };
if (!token || !account) warn('no Cloudflare credentials');

const page = readFileSync(new URL('../classic.html', import.meta.url), 'utf8');
const sitekey = (page.match(/const TURNSTILE_SITEKEY = "([^"]*)";/) || [])[1];
if (!sitekey) { console.log('Turnstile is off in classic.html; nothing to sync.'); process.exit(0); }

// wrangler.jsonc: only whole-line comments are used, so dropping them leaves plain JSON
const config = JSON.parse(readFileSync(new URL('./wrangler.jsonc', import.meta.url), 'utf8').split('\n').filter(l => !l.trim().startsWith('//')).join('\n'));
const wanted = config.vars.ALLOWED_ORIGINS.split(',').map(o => new URL(o.trim()).hostname).filter(h => h !== 'localhost' && h !== '127.0.0.1');

const api = `https://api.cloudflare.com/client/v4/accounts/${account}/challenges/widgets/${sitekey}`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const call = async (init = {}) => {
  try { return await (await fetch(api, { headers, ...init })).json(); } catch (err) { warn(err.message); }
};
const got = await call();
if (!got.success) warn(JSON.stringify(got.errors));
const w = got.result;
const missing = wanted.filter(h => !w.domains.includes(h));
if (!missing.length) { console.log(`Turnstile hostnames already cover ${wanted.join(', ')}.`); process.exit(0); }

const body = { name: w.name, mode: w.mode, domains: [...new Set([...w.domains, ...wanted])], bot_fight_mode: w.bot_fight_mode, region: w.region };
if (w.clearance_level) body.clearance_level = w.clearance_level;
const put = await call({ method: 'PUT', body: JSON.stringify(body) });
if (!put.success) warn(JSON.stringify(put.errors));
console.log(`Turnstile hostnames now: ${put.result.domains.join(', ')}`);
