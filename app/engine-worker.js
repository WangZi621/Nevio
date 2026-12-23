// The model in the background, so the page never freezes while it loads or scores. Messages:
//   in   { id, op, args }                 out  { id, result } or { id, error }
//   out  { state } whenever loading moves on (see engine-core.js)
import * as core from './engine-core.js';

const OPS = { prepare: core.prepare, score: core.score, steps: core.steps, weights: core.weights };
core.onState(state => self.postMessage({ state }));
self.onmessage = async ({ data: { id, op, args = [] } }) => {
  try {
    self.postMessage({ id, result: await OPS[op](...args) });
  } catch (e) {
    self.postMessage({ id, error: (e && e.message) || 'Nevio could not run.' });
  }
};
