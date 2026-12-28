// Small helpers for the page. Text from the person using the app only ever reaches it as text
// (textContent, .value), through h() below.
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export function h(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}
export const facts = rows => rows.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]);
export const pct = v => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '');
export const label = (list, v) => (list.find(([k]) => k === v) || [, ''])[1];
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
export const ask = message => (window.nevioDesktop ? window.nevioDesktop.confirm(message) : window.confirm(message));
export const daysAgo = iso => {
  const n = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  return n < 1 ? 'today' : n === 1 ? '1 day ago' : `${n} days ago`;
};
export const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');
export function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
// Shows one screen (app.js fills this in, so the screens don't have to import it).
export const screen = { show: () => {} };
