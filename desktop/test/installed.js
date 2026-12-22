// Run on the build machine after installing Nevio-Setup.exe or Nevio-linux.deb: opens the installed app and
// waits for the real sign-in page (nobody is signed in there). Usage: node test/installed.js <path to it>
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { _electron } = require('playwright-core');

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nevio-installed-'));
  const app = await _electron.launch({ executablePath: process.argv[2], args: [`--user-data-dir=${profile}`], timeout: 60000 });
  try {
    let url = '';
    for (let i = 0; i < 300 && !url.includes('cloudflareaccess.com'); i++) {
      await new Promise(done => setTimeout(done, 100));
      url = app.windows().map(w => w.url()).find(u => u.includes('cloudflareaccess.com')) || app.windows().map(w => w.url()).join(' ');
    }
    console.log('window:', url.split('?')[0]);
    assert.ok(url.includes('cloudflareaccess.com'), 'the installed app should open on the Nevio sign-in page');
  } finally {
    await app.close();
  }
})().catch(e => { console.error(e.message); process.exit(1); });
