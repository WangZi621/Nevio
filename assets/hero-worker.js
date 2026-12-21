// Runs the home page's hero model (hero-core.js) off the page's main thread, so scrolling and clicks stay
// smooth on slow computers while the model downloads, compiles and scores. Messages:
//   in  { id, op: 'prepare' }            out { id, progress: [loaded, total] } ... { id, preparing: true } ... { id, ok: true }
//   in  { id, op: 'run', sample }        out { id, ok: true, result }
//   any failure                          out { id, error: message }
import { prepare, run } from './hero-core.js?v=20261222';

self.onmessage = async ({ data }) => {
  const { id, op } = data || {};
  try {
    if (op === 'prepare') {
      await prepare({ onProgress: (loaded, total) => self.postMessage({ id, progress: [loaded, total] }), onPreparing: () => self.postMessage({ id, preparing: true }) });
      self.postMessage({ id, ok: true });
    } else if (op === 'run') {
      const result = await run(data.sample);
      self.postMessage({ id, ok: true, result });
    } else self.postMessage({ id, error: 'Unknown request.' });
  } catch (err) {
    self.postMessage({ id, error: (err && err.message) || 'The model could not run here.' });
  }
};
