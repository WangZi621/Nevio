// Puts the pilot app's files and the model into desktop/web/, ready to be packed into the installer.
// The list is the one the web app keeps for offline use (app/sw.js), so the two can't drift apart.
const fs = require('node:fs');
const path = require('node:path');

const desktop = path.join(__dirname, '..');
const repo = path.join(desktop, '..');
const out = path.join(desktop, 'web');
const sw = fs.readFileSync(path.join(repo, 'app', 'sw.js'), 'utf8');
const list = name => {
  const match = sw.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`));
  if (!match) throw new Error(`app/sw.js has no ${name} list`);
  return [...match[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
};

fs.rmSync(out, { recursive: true, force: true });
const files = [...new Set([...list('SHELL'), ...list('MODEL'), ...list('PHOTOS')].map(f => (f.endsWith('/') ? `${f}index.html` : f)))];
for (const file of files) {
  const to = path.join(out, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(repo, file), to);
}
fs.mkdirSync(path.join(out, 'desktop'), { recursive: true });
fs.copyFileSync(path.join(desktop, 'pages', 'offline.html'), path.join(out, 'desktop', 'offline.html'));

// The installer's icon is the site's logo.
fs.mkdirSync(path.join(desktop, 'build'), { recursive: true });
fs.copyFileSync(path.join(repo, 'img', 'logo-512.png'), path.join(desktop, 'build', 'icon.png'));
console.log(`copied ${files.length} app files to desktop/web`);
