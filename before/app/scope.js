// A dermatoscope plugged in by USB usually shows up as a camera (a USB video device): live view with
// focus and light checks, pick the device, capture one frame at full resolution. Two panels use it: the
// photo step of a case, and Check the dermatoscope. The camera itself is in camera.js.
import { $, h } from './ui.js';
import { settings, changeSettings } from './state.js';
import { cameraPanel, cameraSupported } from './camera.js';

export let camOff = () => {}; // set when this browser can show a camera
let checkCam = null;
export const startCheck = () => { if (checkCam) checkCam.start(); };

export function wireScope({ onPhoto, onChange }) {
  if (cameraSupported()) {
    const panel = $('#scope-cam'), scopeBtn = $('#c-scope'), shot = $('#cam-shot');
    const live = cameraPanel({
      video: $('#cam-video'), pick: $('#cam-pick'), note: $('#cam-note'), meter: $('#cam-meter'),
      onReady: ok => { shot.disabled = !ok; if (ok) shot.scrollIntoView({ block: 'nearest' }); }, // Capture is often below the fold on a laptop
    });
    checkCam = cameraPanel({
      video: $('#check-video'), pick: $('#check-pick'), note: $('#check-note'), meter: $('#check-meter'),
      onReady: async ok => {
        if (ok && settings && !settings.scopeChecked) await changeSettings({ scopeChecked: true });
      },
    });
    const closePanel = () => { live.stop(); panel.hidden = true; scopeBtn.setAttribute('aria-expanded', 'false'); };
    // Never leave the camera on behind the user's back: stop it when they leave, hide the tab or close the app.
    camOff = () => { closePanel(); checkCam.stop(); };
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') { closePanel(); scopeBtn.focus(); } });
    addEventListener('hashchange', () => {
      if (!/^#\/?(new|practice)\b/.test(location.hash)) closePanel();
      if (!/^#\/?scope\b/.test(location.hash)) checkCam.stop();
    });
    addEventListener('pagehide', camOff);
    document.addEventListener('visibilitychange', () => { if (document.hidden) camOff(); });
    scopeBtn.hidden = false;
    scopeBtn.addEventListener('click', () => { panel.hidden = false; scopeBtn.setAttribute('aria-expanded', 'true'); $('#cam-pick').focus(); live.start(); });
    $('#cam-close').addEventListener('click', () => { closePanel(); scopeBtn.focus(); });
    $('#check-again').addEventListener('click', () => checkCam.start());
    shot.addEventListener('click', async () => {
      const own = live.isOwn(), b = await live.capture();
      if (!b) return;
      closePanel(); scopeBtn.focus(); onPhoto(b, !own);
    });
    navigator.mediaDevices.addEventListener('devicechange', onChange);
  } else {
    $('#check-cam').replaceChildren(h('p', { text: "This browser can't show a camera. Save the photo with the dermatoscope's own software, then use Choose a photo." }));
  }
}
