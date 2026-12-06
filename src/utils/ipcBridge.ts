import type {
  ImagePickResult,
  OpenResult,
  SaveResult,
  SteamExportResult,
  SteamPackagePayload,
  SteamStatus,
  SystemSpecs,
} from '../types/electron';
import { optimizeImportedImageDataUrl } from './imageOptimizer';
import { askPersistentStorage, fsaOpen, fsaSave, idbGet, idbSet } from './webStorage';

export const isElectronEnv = (): boolean => Boolean(window.indieForgeAPI?.isElectron);

export async function saveProjectToDisk(
  json: string,
  suggestedName: string,
  currentPath: string | null,
): Promise<SaveResult> {
  if (window.indieForgeAPI) {
    return window.indieForgeAPI.saveProject({ json, suggestedName, currentPath });
  }
  const fsa = await fsaSave(json, suggestedName, currentPath).catch(() => null);
  if (fsa) return fsa;
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${suggestedName || 'my-indie-game'}.indieforge.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  return { ok: true, filePath: `${suggestedName}.indieforge.json` };
}

export async function openProjectFromDisk(): Promise<OpenResult> {
  if (window.indieForgeAPI) {
    return window.indieForgeAPI.openProject();
  }
  const fsa = await fsaOpen().catch(() => null);
  if (fsa) return fsa;
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.indieforge.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve({ ok: false, canceled: true });
        return;
      }
      const json = await file.text();
      resolve({ ok: true, filePath: file.name, json });
    };
    input.click();
  });
}

export async function exportPlayableHtml(html: string, suggestedName: string): Promise<SaveResult> {
  if (window.indieForgeAPI) {
    return window.indieForgeAPI.exportHtmlGame({ html, suggestedName });
  }
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${suggestedName || 'indie-game'}-playable.html`;
  anchor.click();
  URL.revokeObjectURL(url);
  return { ok: true, filePath: `${suggestedName}-playable.html` };
}

export async function exportZipArchive(bytes: Uint8Array, suggestedName: string, fileName?: string, title?: string): Promise<SaveResult> {
  if (window.indieForgeAPI?.exportZipPackage) {
    return window.indieForgeAPI.exportZipPackage({ bytes, suggestedName, fileName, title });
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName || `${suggestedName || 'steam-game'}-steam-build.zip`;
  anchor.click();
  URL.revokeObjectURL(url);
  return { ok: true, filePath: fileName || `${suggestedName}-steam-build.zip` };
}

export async function exportSteamPackageToDisk(
  payload: SteamPackagePayload,
  fallbackBuildBytes: () => Uint8Array,
): Promise<SteamExportResult> {
  if (window.indieForgeAPI?.exportSteamPackage) {
    return window.indieForgeAPI.exportSteamPackage(payload);
  }
  return exportZipArchive(fallbackBuildBytes(), payload.suggestedFileName);
}

export async function exportPersonalLauncherToDisk(
  payload: SteamPackagePayload,
): Promise<SteamExportResult> {
  if (window.indieForgeAPI?.exportLocalLauncher) {
    return window.indieForgeAPI.exportLocalLauncher(payload);
  }
  const htmlRes = await exportPlayableHtml(payload.gameHtml, payload.slug);
  return { ...htmlRes, includesRuntime: false };
}

export async function pickImageAsset(): Promise<ImagePickResult> {
  if (window.indieForgeAPI) {
    const picked = await window.indieForgeAPI.pickImage();
    if (picked.ok && picked.dataUrl) {
      const opt = await optimizeImportedImageDataUrl(picked.dataUrl);
      return { ...picked, dataUrl: opt.dataUrl };
    }
    return picked;
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve({ ok: false, canceled: true });
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        const rawUrl = String(reader.result || '');
        const opt = await optimizeImportedImageDataUrl(rawUrl);
        resolve({
          ok: true,
          dataUrl: opt.dataUrl,
          fileName: file.name,
        });
      };
      reader.onerror = () => resolve({ ok: false, error: 'Failed to read image' });
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

export async function pickAudioAsset(): Promise<ImagePickResult> {
  if (window.indieForgeAPI?.pickAudio) {
    return window.indieForgeAPI.pickAudio();
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve({ ok: false, canceled: true });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        resolve({
          ok: true,
          dataUrl: String(reader.result || ''),
          fileName: file.name,
        });
      };
      reader.onerror = () => resolve({ ok: false, error: 'Failed to read audio file' });
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

export async function fetchSteamStatus(): Promise<SteamStatus> {
  if (window.indieForgeAPI) {
    return window.indieForgeAPI.getSteamStatus();
  }
  return {
    platform: 'local-browser',
    electronVersion: 'web',
    appId: 'local',
    steamworksReady: false,
    mode: 'on-premise-local',
    note: 'Run `npm start` to launch the standalone On-Premise Electron desktop app directly from your local disk.',
  };
}

export async function loadDiskAutosave(): Promise<OpenResult> {
  if (window.indieForgeAPI?.loadWorkspaceAutosave) {
    return window.indieForgeAPI.loadWorkspaceAutosave();
  }
  // browser editor: IndexedDB
  try {
    const json = await idbGet<string>('autosave');
    return json ? { ok: true, json } : { ok: false };
  } catch {
    return { ok: false };
  }
}

export async function saveDiskAutosave(json: string): Promise<SaveResult & { bytes?: number }> {
  if (window.indieForgeAPI?.saveWorkspaceAutosave) {
    return window.indieForgeAPI.saveWorkspaceAutosave(json);
  }
  try {
    askPersistentStorage();
    await idbSet('autosave', json);
    return { ok: true, bytes: json.length };
  } catch {
    return { ok: false };
  }
}

export async function openLocalWorkspaceFolder(): Promise<SaveResult> {
  if (window.indieForgeAPI?.openWorkspaceFolder) {
    return window.indieForgeAPI.openWorkspaceFolder();
  }
  return { ok: false };
}

export async function fetchSystemSpecs(): Promise<SystemSpecs> {
  if (window.indieForgeAPI?.getSystemSpecs) {
    return window.indieForgeAPI.getSystemSpecs();
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const totalRamMb = Math.round((nav.deviceMemory || 8) * 1024);
  return {
    platform: navigator.platform || 'local',
    arch: 'x64',
    hostname: 'localhost',
    cpuModel: 'Local Browser Hardware',
    cpuCores: navigator.hardwareConcurrency || 4,
    totalRamMb,
    freeRamMb: Math.round(totalRamMb * 0.5),
    electronVersion: 'browser-runtime',
    dataDir: 'Browser Storage',
    workspaceBytes: 0,
    offlineLocked: true,
  };
}
