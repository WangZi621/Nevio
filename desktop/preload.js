// The two things the app's page asks of the desktop shell: a yes-or-no question (the browser's own pop-up
// can leave Electron's text boxes unable to take typing on Windows, so the shell asks it), and signing out.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nevioDesktop', {
  confirm: message => ipcRenderer.sendSync('nevio-confirm', String(message)),
  signOut: () => ipcRenderer.send('nevio-signout'),
});
