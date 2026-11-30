/** Preload: the only bridge between renderer and main (contextIsolation on). */
const { contextBridge, ipcRenderer } = require('electron');
const call = (ch, payload) => ipcRenderer.invoke(ch, payload);
const packaged = process.argv.includes('--sabretooth-packaged=1');

contextBridge.exposeInMainWorld('sabretooth', {
  packaged,
  menu: {
    newGame: ({ style, difficulty, level, replaceRunId, sandboxOptions, mainCat, tutorial }) => call('menu:newGame', { style, difficulty, level, replaceRunId, sandboxOptions, mainCat, tutorial }),
    loadSave: (runId, saveId) => call('menu:loadSave', { runId, saveId }),
    deleteSave: (runId, saveId) => call('menu:deleteSave', { runId, saveId }),
    deleteRun: (runId) => call('menu:deleteRun', { runId }),
    newLineage: (runId) => call('menu:newLineage', { runId })
  },
  game: {
    legacyEnd: (runId) => call('game:legacyEnd', { runId }),
    save: (runId, kind, game) => call('game:save', { runId, kind, game })
  },
  saves: { list: () => call('saves:list') },
  achievements: { list: () => call('achievements:list'), earn: (row) => call('achievements:earn', row) },
  portraits: { load: (pose) => call('portraits:load', { pose }) },
  settings: {
    get: () => call('settings:get'),
    set: (patch) => call('settings:set', { patch }),
    reset: (section) => call('settings:reset', { section }),
    stage: (patch) => call('settings:stage', { patch })
  },
  storyteller: { check: (mode) => call('storyteller:check', { mode }), effective: (mode) => call('storyteller:effective', { mode }) },
  copy: { get: () => call('copy:get') },
  app: { info: () => call('app:info'), quit: () => call('app:quit') },
  log: (level, text) => ipcRenderer.send('log:renderer', { level, text }),   // M1: renderer warnings → logs/menu.log
  onToast: (fn) => ipcRenderer.on('toast', (_e, msg) => fn(msg)),
  onLegacyEnd: (fn) => ipcRenderer.on('legacyEnd', (_e, msg) => fn(msg)),
  onWindowChrome: (fn) => {
    const listener = (_e, msg) => fn(msg);
    ipcRenderer.on('window:chrome', listener);
    return () => ipcRenderer.removeListener('window:chrome', listener);
  },
  dev: packaged ? null : {
    installOverlapFixture: (name) => call('dev:installOverlapFixture', { name })
  }
});
