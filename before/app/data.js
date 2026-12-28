// The de-identified export, the clinic's own backup, and erasing this device.
import { $, facts, download, stamp } from './ui.js';
import { settings, changeSettings, forgetSettings, loadSettings } from './state.js';
import { fromBackup, toCsv } from './records.js';
import { forgetFiles } from './results.js';
import * as store from './store.js';

export function wireData(erased) {
  $('#d-export').addEventListener('click', exportStudy);
  $('#d-backup').addEventListener('click', backup);
  $('#d-restore').addEventListener('change', restoreBackup);
  $('#d-erase').addEventListener('click', () => { $('#d-erase-yes').hidden = false; $('#d-erase-yes').focus(); });
  $('#d-erase-yes').addEventListener('click', async () => { await store.eraseAll(); forgetSettings(); forgetFiles(); erased(); });
}

export function renderData() {
  const s = settings;
  $('#d-facts').replaceChildren(...facts([
    ['Site', s.site], ['Device', s.device], ['Clinician code', s.clinician || 'Not given'],
    ['Set up', new Date(s.created).toLocaleDateString()], ['Last export', s.lastExport ? new Date(s.lastExport).toLocaleDateString() : 'Never'],
  ]));
  $('#d-export-note').textContent = '';
  $('#d-status').textContent = '';
  $('#d-erase-yes').hidden = true;
}

async function exportStudy() {
  const cases = await store.allCases();
  download(`nevio-pilot-${settings.site}-${settings.device}-${stamp()}.csv`, 'text/csv', toCsv(cases.slice().reverse()));
  await changeSettings({ lastExport: new Date().toISOString() });
  renderData();
  $('#d-export-note').textContent = `Exported ${cases.length} case${cases.length === 1 ? '' : 's'}. Send it to us only if you want to share your test results.`;
}

async function backup() {
  const cases = await store.allCases();
  const { site, device, clinician, seq, created } = settings;
  download(`nevio-pilot-backup-${site}-${device}-${stamp()}.json`, 'application/json', JSON.stringify({ format: 'nevio-pilot-backup', version: 1, saved: new Date().toISOString(), settings: { site, device, clinician, seq, created }, cases }, null, 1));
  $('#d-status').textContent = `Backed up ${cases.length} case${cases.length === 1 ? '' : 's'}. Keep the file at the clinic.`;
}

async function restoreBackup(e) {
  const f = e.target.files[0];
  e.target.value = '';
  const status = $('#d-status');
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || data.format !== 'nevio-pilot-backup' || !Array.isArray(data.cases)) throw new Error("This isn't a Nevio pilot backup.");
    const ok = data.cases.map(fromBackup).filter(Boolean);
    // restoring onto a fresh device (say, after it was erased): carry on as the backed-up device
    const s = data.settings || {};
    const mine = (await store.allCases()).filter(c => c.device === settings.device);
    if (!mine.length && s.site === settings.site && /^[A-Z]{2}$/.test(s.device || '')) {
      await changeSettings({ device: s.device, seq: Number.isInteger(s.seq) && s.seq >= 0 && s.seq < 100000 ? s.seq : 0 });
    }
    const added = await store.restore(ok, null);
    await loadSettings();
    status.textContent = `Restored ${added} case${added === 1 ? '' : 's'}${ok.length < data.cases.length ? `; ${data.cases.length - ok.length} didn't fit the format` : ''}.`;
  } catch (err) {
    status.textContent = err instanceof SyntaxError ? "This file can't be read as a backup." : err.message;
  }
}
