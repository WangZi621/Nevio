// Points the website at the signup API (and optionally Cloudflare Turnstile), keeping the page's
// Content-Security-Policy and script hashes in step. No dependencies. From the repo root:
//
//   node api/configure-page.mjs --api https://nevio-api.<account>.workers.dev [--turnstile <site key>]
//   node api/configure-page.mjs --off            (back to email only)
//   node api/configure-page.mjs --hashes         (after editing an inline script: refresh its hashes only)
//   node api/configure-page.mjs --booking <link> (show the Book a call buttons, linking to Cal.com, Calendly...; --booking off hides them)
//
// It edits index.html in place and prints what changed.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const file = new URL('../index.html', import.meta.url);
const scriptHashes = html => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);

// --booking <https link> | --booking off: point every "Book a 15-minute call" button (data-booking) at a
// scheduling page such as Cal.com or Calendly, or hide them again. It is a plain link, so no CSP change.
if (args.includes('--booking')) {
  const v = opt('--booking');
  let url = '';
  if (v && v !== 'off') {
    const u = new URL(v);
    if (u.protocol !== 'https:') throw new Error('the booking link must be https');
    url = u.href.replace(/"/g, '%22');
  }
  for (const name of ['index.html', 'demo.html', 'pilot.html']) {
    const f = new URL(`../${name}`, import.meta.url);
    const html = readFileSync(f, 'utf8');
    let n = 0;
    const out = html.replace(/(<a class="[^"]*" href=")[^"]*(" data-booking)(?: hidden)?>/g, (_, a, b) => { n++; return `${a}${url}${b}${url ? '' : ' hidden'}>`; });
    writeFileSync(f, out);
    console.log(`${name}: ${n} booking button${n === 1 ? '' : 's'} ${url ? `now link to ${url}` : 'hidden'}.`);
  }
  process.exit(0);
}

// --hashes: after editing an inline script, refresh only its hashes and keep every other source
if (args.includes('--hashes')) {
  let html = readFileSync(file, 'utf8');
  const m = html.match(/script-src ([^;"]*);/);
  if (!m) throw new Error('could not find script-src');
  const others = m[1].split(/\s+/).filter(t => t && !t.startsWith("'sha256-"));
  const hashes = scriptHashes(html);
  html = html.replace(m[0], `script-src ${[...hashes, ...others].join(' ')};`);
  writeFileSync(file, html);
  console.log(`index.html: ${hashes.length} script hashes updated; kept ${others.join(' ') || 'no other sources'}.`);
  process.exit(0);
}
const off = args.includes('--off');
const api = off ? '' : opt('--api');
const sitekey = off ? '' : (opt('--turnstile') ?? null);
if (!off && !api) {
  console.error('usage: node api/configure-page.mjs --api https://nevio-api.<account>.workers.dev [--turnstile <site key>] | --off');
  process.exit(1);
}
let origin = '';
if (api) {
  const u = new URL(api);
  if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') throw new Error('the API must be https');
  origin = u.origin;
}
let s = readFileSync(file, 'utf8');
const swap = (re, to, what) => { if (!re.test(s)) throw new Error(`could not find ${what}`); s = s.replace(re, to); };

swap(/const SIGNUP_API = "[^"]*";/, `const SIGNUP_API = "${api ? `${origin}/v1/signup` : ''}";`, 'SIGNUP_API');
if (sitekey !== null) {
  if (sitekey && !/^[0-9a-zA-Z_-]{10,64}$/.test(sitekey)) throw new Error('that does not look like a Turnstile site key');
  swap(/const TURNSTILE_SITEKEY = "[^"]*";/, `const TURNSTILE_SITEKEY = "${sitekey}";`, 'TURNSTILE_SITEKEY');
}
const ts = /const TURNSTILE_SITEKEY = "([^"]+)";/.test(s);

// connect-src: FormSubmit (the email backup) plus the API's origin
swap(/connect-src [^;"]*;/, `connect-src https://formsubmit.co${origin ? ` ${origin}` : ''};`, 'connect-src');
// frame-src: Turnstile's frame only when it is on
swap(/frame-src [^;"]*;/, `frame-src ${ts ? 'https://challenges.cloudflare.com' : "'none'"};`, 'frame-src');
// script-src: the hashes of the inline scripts, plus Turnstile's script only when it is on
const hashes = scriptHashes(s);
swap(/script-src [^;"]*;/, `script-src ${hashes.join(' ')}${ts ? ' https://challenges.cloudflare.com' : ''};`, 'script-src');

writeFileSync(file, s);
console.log(`index.html: SIGNUP_API ${api ? `${origin}/v1/signup` : 'off'}; Turnstile ${ts ? 'on' : 'off'}; ${hashes.length} script hashes updated.`);
