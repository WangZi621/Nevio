// Names and addresses the app's files share.
export const APP_VERSION = '2026-12-24b';
export const MODEL_NAME = 'nevio-research-v3';
export const MODEL_URL = '/assets/model/nevio-research-v3.onnx';
// the runtime's own files: all of them, or the model can't run offline
export const RUNTIME = ['/assets/ort/ort-wasm-simd-threaded.mjs', '/assets/ort/ort-wasm-simd-threaded.wasm'];
// The desktop app (desktop/) serves these same files from the installation itself, so there is nothing to
// install or cache, and it says so instead.
export const DESKTOP = typeof location !== 'undefined' && location.protocol === 'nevio:';
// The photo test (photo-test.js): clinicians judge photos before and after Nevio's answer. Closed, it is a trial
// run for the team and is offered only under Help. Open it only once an ethics board (IRB) has approved it: put
// its reference in `approval`, bump the version here and in sw.js, and Home offers it to every clinic.
export const PHOTO_TEST = { open: false, approval: '' };
export const PRACTICE = { id: '5700648', patient: { age: 65, sex: 'female', site: 'head/neck', melanocytic: 'yes' } };
