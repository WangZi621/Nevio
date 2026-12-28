// The home page's hero window, run for real, from the page's side. The model downloads, compiles and scores
// in a worker (hero-worker.js, with hero-core.js doing the work), so the page never freezes while it runs.
// Browsers without module workers run the same code here instead.
// Sample photos only: hero-core.js scores nothing but the eight ISIC samples.
export const MODEL_MB = 21, RUNTIME_MB = 14;

let worker = null, seq = 0, local = null;
const waiting = new Map();

function startWorker() {
  try {
    const w = new Worker(new URL('./hero-worker.js?v=20261222', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      const job = waiting.get(data.id); if (!job) return;
      if (data.progress) { if (job.onProgress) job.onProgress(...data.progress); return; }
      if (data.preparing) { if (job.onPreparing) job.onPreparing(); return; }
      waiting.delete(data.id);
      if (data.error) job.reject(new Error(data.error)); else job.resolve(data.result);
    };
    w.onerror = () => { for (const [, job] of waiting) job.reject(new Error('worker')); waiting.clear(); worker = null; };
    return w;
  } catch (e) { return null; }
}
const ask = (msg, hooks = {}) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject, ...hooks }); worker.postMessage({ id, ...msg }); });

export async function prepare(hooks = {}) {
  if (!local) {
    if (!worker) worker = startWorker();
    if (worker) {
      try { return await ask({ op: 'prepare' }, hooks); }
      catch (err) { if (err.message !== 'worker') throw err; worker = null; } // no module workers here: fall back
    }
    local = await import('./hero-core.js?v=20261222');
  }
  return local.prepare(hooks);
}

export async function run(sample) {
  if (local) return local.run(sample);
  return ask({ op: 'run', sample });
}
