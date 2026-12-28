// A camera for a USB dermatoscope (or the phone's own): live view, picking the right device, a live
// focus and light check, and one full-resolution still. Nothing is recorded or kept until capture.
import { checkPhoto } from './quality.js';

export const CAM_KEY = 'nevio-scope-camera'; // which camera on this device is the dermatoscope (a device id, nothing about patients)
export const cameraSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

const BUILT_IN = /integrated|built-?in|facetime|front|back|rear|user|environment|webcam|hd camera|ir camera/i;
const SCOPE = /derm|dino|firefly|medicam|scope|usb/i, NAMED_SCOPE = /derm|dino|firefly|medicam|scope/i;

const saved = () => { try { return localStorage.getItem(CAM_KEY) || ''; } catch { return ''; } };
export const remember = id => { try { if (id) localStorage.setItem(CAM_KEY, id); } catch { /* no storage */ } };

// The camera picked last time on this device, or else the first one that looks like a dermatoscope or
// isn't built in.
export function likelyScope(cams) {
  return cams.find(d => d.deviceId && d.deviceId === saved())
    || cams.find(d => d.label && SCOPE.test(d.label) && !/integrated|built-?in|facetime/i.test(d.label))
    || cams.find(d => d.label && !BUILT_IN.test(d.label))
    || null;
}

export async function cameras() {
  if (!cameraSupported()) return [];
  return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
}

/**
 * Runs a camera inside `video`, with `pick` (a select) to change device and `note` for messages.
 * `meter` (a list element) shows focus, light and contrast a few times a second.
 */
export function cameraPanel({ video, pick, note, meter, onReady = () => {} }) {
  const intro = note.textContent;
  let stream = null, timer = 0, run = 0;

  const release = () => {
    clearInterval(timer);
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    video.srcObject = null;
    if (meter) meter.replaceChildren();
  };
  // Off, including any start still waiting on a permission prompt or a slow USB camera.
  const stop = () => { run++; release(); };

  const measure = () => {
    if (!meter || !video.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = Math.round((640 * video.videoHeight) / video.videoWidth);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    const HINTS = { focus: 'hold still', exposure: 'adjust the light', contrast: 'center the lesion' };
    const checks = checkPhoto(c).checks.filter(k => k.key !== 'size');
    meter.replaceChildren(...checks.map(k => {
      const li = document.createElement('li');
      li.className = k.ok ? 'ok' : 'bad';
      li.textContent = k.ok ? `${k.key === 'exposure' ? 'Light' : k.label === 'In focus' ? 'Focus' : k.label} good` : `${k.key === 'exposure' ? 'Light' : k.key === 'focus' ? 'Focus' : k.label}: ${HINTS[k.key]}`;
      return li;
    }));
  };

  const start = async id => {
    stop();
    const mine = run;
    note.textContent = intro;
    onReady(false);
    // The sensor's own full frame: most dermoscopy cameras are 4:3, and asking for a wide picture can cut
    // the top and bottom off the round view.
    const size = { width: { ideal: 4096 }, height: { ideal: 3072 }, aspectRatio: { ideal: 4 / 3 }, resizeMode: { ideal: 'none' } };
    let got;
    try {
      got = await navigator.mediaDevices.getUserMedia({ video: id ? { deviceId: { exact: id }, ...size } : size, audio: false });
    } catch (e) {
      if (mine !== run) return;
      if (id && e.name === 'OverconstrainedError') return start(null);
      note.textContent = e.name === 'NotAllowedError' ? 'Camera access was blocked. Allow the camera for this app, then try again.'
        : e.name === 'NotFoundError' ? 'No camera was found. Check that the dermatoscope is plugged in and switched on, then try again.'
        : `The camera did not start (${e.name}). Try unplugging the dermatoscope and plugging it in again.`;
      return;
    }
    if (mine !== run) { got.getTracks().forEach(t => t.stop()); return; } // closed or restarted while it was starting
    stream = got;
    video.srcObject = stream;
    // Unplugged or switched off: say so, and don't let Capture take a black frame.
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (mine !== run) return;
      release();
      onReady(false);
      note.textContent = 'The camera stopped. Check the cable and that the dermatoscope is on, then start it again.';
    });
    onReady(true);
    const cur = stream.getVideoTracks()[0].getSettings().deviceId;
    const cams = await cameras();
    if (mine !== run) return;
    pick.replaceChildren(...cams.map((d, i) => Object.assign(document.createElement('option'), { value: d.deviceId, textContent: d.label || `Camera ${i + 1}` })));
    if (cur) pick.value = cur;
    // First time round, move from the laptop's own camera to the dermatoscope.
    if (!id) {
      const want = likelyScope(cams);
      if (want && want.deviceId !== cur) return start(want.deviceId);
    }
    note.textContent = cams.length > 1 ? `${intro} ${cams.length} cameras found; if this isn't the dermatoscope, pick another above.` : intro;
    timer = setInterval(measure, 500);
  };

  pick.addEventListener('change', () => { remember(pick.value); start(pick.value); });

  // A still from the camera itself where it offers one (often sharper than a video frame), else the live frame.
  const capture = async () => {
    if (!stream || !video.videoWidth) return null;
    remember(pick.value);
    const track = stream.getVideoTracks()[0];
    if ('ImageCapture' in window) {
      try { const b = await new ImageCapture(track).takePhoto(); if (b && b.size) return b; } catch { /* fall back to the frame */ }
    }
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    return new Promise(done => c.toBlob(done, 'image/jpeg', 0.95));
  };

  // the device's own camera, going by its name, rather than a connected one
  // A name that says dermatoscope wins ("DermLite Webcam"). "USB" alone doesn't: many laptops' own cameras are
  // called "USB2.0 HD UVC WebCam", and taking one for a dermatoscope would hide the warning. The app asks instead.
  const isOwn = () => { const o = pick.selectedOptions[0]; return !!o && !NAMED_SCOPE.test(o.textContent) && BUILT_IN.test(o.textContent); };

  return { start: () => start(null), stop, capture, isOwn };
}
