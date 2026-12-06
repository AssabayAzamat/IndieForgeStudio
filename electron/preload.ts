import { contextBridge, ipcRenderer } from 'electron';

export interface SaveProjectPayload {
  json: string;
  suggestedName?: string;
  currentPath?: string | null;
}

export interface ExportHtmlPayload {
  html: string;
  suggestedName?: string;
}

contextBridge.exposeInMainWorld('indieForgeAPI', {
  isElectron: true,
  saveProject: (payload: SaveProjectPayload) => ipcRenderer.invoke('project:save-file', payload),
  openProject: () => ipcRenderer.invoke('project:open-file'),
  exportHtmlGame: (payload: ExportHtmlPayload) => ipcRenderer.invoke('project:export-html', payload),
  exportZipPackage: (payload: { bytes: Uint8Array; suggestedName?: string; fileName?: string; title?: string }) =>
    ipcRenderer.invoke('project:export-zip', payload),
  exportSteamPackage: (payload: Record<string, unknown>) =>
    ipcRenderer.invoke('project:export-steam-package', payload),
  exportLocalLauncher: (payload: Record<string, unknown>) =>
    ipcRenderer.invoke('project:export-local-launcher', payload),
  startPhonePreview: (payload: { files: { path: string; content: string | Uint8Array; type: string }[] }) =>
    ipcRenderer.invoke('preview:start', payload),
  stopPhonePreview: () => ipcRenderer.invoke('preview:stop'),
  androidCreateKey: (payload: Record<string, unknown>) => ipcRenderer.invoke('android:create-key', payload),
  androidPickKey: () => ipcRenderer.invoke('android:pick-key'),
  androidKeyInfo: (path: string) => ipcRenderer.invoke('android:key-info', { path }),
  androidExportCertificate: (path: string) => ipcRenderer.invoke('android:export-certificate', { path }),
  androidBuild: (payload: Record<string, unknown>) => ipcRenderer.invoke('android:build', payload),
  updateGetSettings: () => ipcRenderer.invoke('update:get-settings'),
  updateSetAuto: (auto: boolean) => ipcRenderer.invoke('update:set-auto', auto),
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  updateOpenPage: () => ipcRenderer.invoke('update:open-page'),
  onUpdateEvent: (cb: (e: Record<string, unknown>) => void) => {
    const fn = (_: unknown, payload: Record<string, unknown>) => cb(payload);
    ipcRenderer.on('update:event', fn);
    return () => ipcRenderer.removeListener('update:event', fn);
  },
  platform: process.platform,
  pickServiceAccount: () => ipcRenderer.invoke('publish:pick-service-account'),
  serviceAccountInfo: (p: string) => ipcRenderer.invoke('publish:service-account-info', p),
  onPublishProgress: (cb: (e: Record<string, unknown>) => void) => {
    const fn = (_: unknown, payload: Record<string, unknown>) => cb(payload);
    ipcRenderer.on('publish:progress', fn);
    return () => ipcRenderer.removeListener('publish:progress', fn);
  },
  licenseStatus: () => ipcRenderer.invoke('license:status'),
  licenseActivate: (text: string) => ipcRenderer.invoke('license:activate', text),
  licenseRemove: () => ipcRenderer.invoke('license:remove'),
  iosBuild: (req: Record<string, unknown>) => ipcRenderer.invoke('ios:build', req),
  gameTargets: () => ipcRenderer.invoke('game:targets'),
  exportGameTargets: (payload: Record<string, unknown>) => ipcRenderer.invoke('game:export-targets', payload),
  exportSteamMulti: (payload: Record<string, unknown>) => ipcRenderer.invoke('game:export-steam-multi', payload),
  onGameExportProgress: (cb: (e: Record<string, unknown>) => void) => {
    const fn = (_: unknown, payload: Record<string, unknown>) => cb(payload);
    ipcRenderer.on('game:export-progress', fn);
    return () => ipcRenderer.removeListener('game:export-progress', fn);
  },
  pickImage: () => ipcRenderer.invoke('asset:pick-image'),
  pickAudio: () => ipcRenderer.invoke('asset:pick-audio'),
  getSteamStatus: () => ipcRenderer.invoke('steam:get-status'),
  loadWorkspaceAutosave: () => ipcRenderer.invoke('workspace:load-autosave'),
  saveWorkspaceAutosave: (json: string) => ipcRenderer.invoke('workspace:save-autosave', { json }),
  openWorkspaceFolder: () => ipcRenderer.invoke('workspace:open-folder'),
  getSystemSpecs: () => ipcRenderer.invoke('system:get-specs'),
  logError: (kind: string, message: string) => ipcRenderer.send('diag:log', { kind, message }),
  openLogsFolder: () => ipcRenderer.invoke('diag:open-logs'),
  saveBugReport: (payload: { text: string; projectJson?: string; suggestedName?: string }) =>
    ipcRenderer.invoke('diag:save-report', payload),
  saveAutosaveSync: (json: string) => ipcRenderer.sendSync('workspace:save-autosave-sync', json),
});
