// This device's settings, shared by every screen. Null until the device is set up.
import * as store from './store.js';

export let settings = null;
export const loadSettings = async () => { settings = await store.getSettings(); return settings; };
// Reads back what was stored: the case counter in storage may be ahead of the copy held here.
export const changeSettings = async patch => { await store.saveSettings({ ...settings, ...patch }); return loadSettings(); };
export const forgetSettings = () => { settings = null; };
