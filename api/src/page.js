// What every page of the team's admin shares: the frame, headers, redirects, and small formatting.
import { BASE_HEADERS, esc } from './util.js';

export const KIT = 'https://github.com/WangZi621/Nevio/blob/main/pilot-kit/';

export const HTML_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Robots-Tag': 'noindex',
  'X-Frame-Options': 'DENY',
};

export const now = () => new Date().toISOString();
export const see = (where, note) => new Response(null, { status: 303, headers: { ...BASE_HEADERS, Location: note ? `${where}${where.includes('?') ? '&' : '?'}done=${note}` : where } });
export const html = (body, status = 200) => new Response(body, { status, headers: { ...BASE_HEADERS, ...HTML_HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
export const notFound = (who, what) => html(layout('Not found', who, `<p>${esc(what)} isn't here. It may have been deleted.</p><p><a href="/">Back to requests</a></p>`), 404);
export const day = iso => (iso ? String(iso).slice(0, 10) : '');
export const stamp = iso => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '');

export function flash(url, notes) {
  const k = url.searchParams.get('done');
  return k && notes[k] ? `<p class="flash" role="status">${esc(notes[k])}</p>` : '';
}

export function mailto(to, subject, body) {
  return `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function layout(title, who, body) {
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
.st{display:inline-block;border-radius:6px;padding:1px 8px;font-size:13px;background:rgba(234,240,238,.08)}.st-new{background:#D7F25A;color:#0A1412}.st-enrolled,.st-active{background:rgba(76,201,160,.2)}.st-check{background:rgba(255,182,72,.25)}.st-lost{background:rgba(255,107,94,.3)}.st-declined,.st-closed,.st-retired{color:#7D8A88}
.facts{display:grid;grid-template-columns:max-content 1fr;gap:6px 18px;margin:16px 0}.facts dt{color:#7D8A88}.facts dd{margin:0}
.msg{white-space:pre-wrap;background:#0A1013;border:1px solid rgba(234,240,238,.1);border-radius:8px;padding:12px 14px}
.stack{display:grid;gap:12px;max-width:560px}label{display:grid;gap:4px;color:#A5B2B0}label.tick{display:flex;gap:10px;align-items:baseline}
input,select,textarea{font:inherit;color:#EAF0EE;background:#0A1013;border:1px solid rgba(234,240,238,.2);border-radius:6px;padding:8px 10px}
button,.btn{font:inherit;font-weight:500;justify-self:start;background:#D7F25A;color:#0A1412;border:0;border-radius:6px;padding:8px 16px;cursor:pointer;text-decoration:none;display:inline-block}
.btn.ghost{background:transparent;color:#EAF0EE;border:1px solid rgba(234,240,238,.25)}button.danger{background:#FF6B5E}
.replies{list-style:none;padding:0;display:grid;gap:10px}.check{display:grid;gap:10px;padding-left:20px}.play{list-style:none;padding:0;display:grid;gap:18px}
.flash{border-left:3px solid #D7F25A;padding:8px 12px;background:#0A1013}.code{font-size:20px;letter-spacing:.02em}.invite .code{font-size:34px;letter-spacing:.08em}form.inline{display:inline-block;margin:8px 12px 0 0}textarea[readonly]{width:100%;max-width:640px}
</style></head><body>
<header><b>Nevio team</b><nav><a href="/">Requests</a><a href="/sites">Sites</a><a href="/equipment">Equipment</a><a href="/playbook">Playbook</a></nav><span class="who">Signed in as ${esc(who || 'team')}</span></header>
<main><h1>${esc(title)}</h1>${body}</main></body></html>`;
}
