// ---- the sky: day by default; the toggle swaps in the night sky, opening from the button, and remembers it ----
const themeMeta = document.querySelector('meta[name="theme-color"]');
function applyTheme(light) {
  if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
  $$('[data-theme-toggle]').forEach(b => { b.setAttribute('aria-pressed', String(!light)); b.setAttribute('aria-label', light ? 'Night sky' : 'Day sky'); if (b.classList.contains('nav-theme')) b.textContent = light ? 'Night sky' : 'Day sky'; });
  themeMeta.setAttribute('content', light ? '#FFFFFF' : '#050C28');
  window.dispatchEvent(new Event('nevio-theme'));
}
applyTheme(document.documentElement.dataset.theme === 'light');
$$('[data-theme-toggle]').forEach(b => b.addEventListener('click', e => {
  const light = document.documentElement.dataset.theme !== 'light';
  try { if (light) localStorage.removeItem('nevio-sky'); else localStorage.setItem('nevio-sky', 'night'); } catch (err) { /* private mode */ }
  if (!document.startViewTransition || reduce.matches) { applyTheme(light); return; }
  const r = b.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top + r.height / 2;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const t = document.startViewTransition(() => applyTheme(light));
  t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] },
    { duration: 760, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}));

