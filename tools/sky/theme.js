// ---- one sky: this design is day only, so the page keeps its light tokens ----
const themeMeta = document.querySelector('meta[name="theme-color"]');
function applyTheme() { document.documentElement.dataset.theme = 'light'; themeMeta.setAttribute('content', '#FFFFFF'); window.dispatchEvent(new Event('nevio-theme')); }
applyTheme();

