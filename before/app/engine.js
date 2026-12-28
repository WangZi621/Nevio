// What the app calls to score a photo. The work happens in a worker; a browser that can't start one runs the
// same code on the page instead (slower to respond, same numbers).
import * as core from './engine-core.js'; // already loaded with the app, so the fallback needs no network

let worker = null, usePage = typeof Worker === 'undefined', seq = 0, listener = () => {}, state = { phase: 'idle' };
const jobs = new Map();
const heard = next => { state = next; listener(state); };

function start() {
  if (worker || usePage) return;
  try {
    worker = new Worker('/app/engine-worker.js', { type: 'module' });
  } catch { usePage = true; return; }
  const mine = worker;
  let spoke = false;
  worker.onmessage = ({ data }) => {
    spoke = true;
    if (data.state) return heard(data.state);
    const job = jobs.get(data.id);
    if (!job) return;
    jobs.delete(data.id);
    if (data.error) job.reject(new Error(data.error)); else job.resolve(data.result);
  };
  worker.onerror = () => { if (worker === mine) { usePage = !spoke; stop('gone'); } }; // never started: use the page from now on
}

function stop(why) {
  if (worker) worker.terminate();
  worker = null;
  heard({ phase: 'idle' });
  const left = [...jobs.values()];
  jobs.clear();
  for (const job of left) job.reject(Object.assign(new Error('Nevio stopped while it was working.'), { why }));
}

async function call(op, ...args) {
  start();
  if (usePage) { core.onState(heard); return core[op](...args); }
  try {
    return await new Promise((resolve, reject) => { const id = ++seq; jobs.set(id, { resolve, reject }); worker.postMessage({ id, op, args }); });
  } catch (e) {
    if (e.why === 'gone' && usePage) return call(op, ...args);
    if (op === 'prepare' || op === 'score') stop(); // a fresh worker next time, whatever state this one was in
    throw e;
  }
}

/** True when scoring can run ahead without the page noticing. */
export const inBackground = () => { start(); return !usePage; };
/** Follow the loading: f({ phase, loaded, total }), called now and on every change. */
export const follow = f => { listener = f; f(state); };
export const prepare = () => call('prepare');
export const score = (tensor, details) => call('score', tensor, details);
export const steps = (tensor, details, photoOnly, all) => call('steps', tensor, details, photoOnly, all);
export const weights = () => call('weights');
