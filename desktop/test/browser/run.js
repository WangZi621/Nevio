// Runs every browser test, three at a time: node test/browser/run.js (or with names: run.js camera data).
const { spawn } = require('child_process'), path = require('path');
const ALL = [['scores', '0'], ['scores', '1'], ['engine'], ['camera'], ['offline'], ['saving'], ['flow'], ['data'], ['phototest'], ['doctors'], ['demo']];
const only = process.argv.slice(2), queue = ALL.filter(([n]) => !only.length || only.includes(n));
let failed = 0;
const next = () => {
  const job = queue.shift();
  if (!job) return Promise.resolve();
  return new Promise(done => {
    let out = '';
    const p = spawn(process.execPath, [path.join(__dirname, `${job[0]}.js`), ...job.slice(1)]), late = setTimeout(() => { out += 'FAIL took too long\n'; p.kill('SIGKILL'); }, 150000);
    for (const s of [p.stdout, p.stderr]) s.on('data', d => { out += d; });
    p.on('close', code => { clearTimeout(late); if (code) failed++; console.log(`== ${job.join(' ')}${code ? ' FAILED' : ''}\n${out.trimEnd()}`); done(); });
  }).then(next);
};
Promise.all([next(), next(), next()]).then(() => { console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0); });
