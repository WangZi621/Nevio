// The one thing the app's page asks of the desktop shell: a yes-or-no question. The browser's own pop-up
// can leave Electron's text boxes unable to take typing on Windows, so the question is asked by the shell.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nevioDesktop', { confirm: message => ipcRenderer.sendSync('nevio-confirm', String(message)) });
