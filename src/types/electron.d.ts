export type GameTarget = 'win32-x64' | 'darwin-arm64' | 'darwin-x64' | 'linux-x64';

export interface UpdateEvent {
  type: 'available' | 'none' | 'progress' | 'ready' | 'error' | 'unavailable';
  version?: string;
  auto?: boolean;
  percent?: number;
  message?: string;
  reason?: string;
}

export interface AndroidKeyResult {
  ok: boolean;
  canceled?: boolean;
  error?: string;
  path?: string;
  sha256?: string;
  commonName?: string;
  encrypted?: boolean;
}

export interface SaveResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  error?: string;
}

export interface OpenResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  json?: string;
  error?: string;
}

export interface ImagePickResult {
  ok: boolean;
  canceled?: boolean;
  dataUrl?: string;
  fileName?: string;
  error?: string;
}

export interface SteamStatus {
  platform: string;
  electronVersion: string;
  appId: string;
  steamworksReady: boolean;
  mode: string;
  note: string;
}

export interface SystemSpecs {
  platform: string;
  arch: string;
  hostname: string;
  cpuModel: string;
  cpuCores: number;
  totalRamMb: number;
  freeRamMb: number;
  electronVersion: string;
  dataDir: string;
  workspaceBytes: number;
  offlineLocked: boolean;
}

export interface SteamPackagePayload {
  slug: string;
  title: string;
  gameHtml: string;
  mainJs: string;
  preloadJs: string;
  packageJson: string;
  steamAppId: string;
  customLogoDataUrl?: string;
  /** 256×256 PNG used for the exe / window icon. */
  iconPngDataUrl?: string;
  author?: string;
  version?: string;
  appBuildVdf: string;
  depotBuildVdf: string;
  readmeTxt: string;
  suggestedFileName: string;
}

export interface SteamExportResult extends SaveResult {
  bytesWritten?: number;
  includesRuntime?: boolean;
}

export interface IndieForgeAPI {
  isElectron: boolean;
  saveProject: (payload: { json: string; suggestedName?: string; currentPath?: string | null }) => Promise<SaveResult>;
  openProject: () => Promise<OpenResult>;
  exportHtmlGame: (payload: { html: string; suggestedName?: string }) => Promise<SaveResult>;
  exportZipPackage: (payload: { bytes: Uint8Array; suggestedName?: string; fileName?: string; title?: string }) => Promise<SaveResult>;
  startPhonePreview?: (payload: { files: { path: string; content: string | Uint8Array; type: string }[] }) => Promise<{ ok: boolean; urls?: string[]; port?: number; error?: string }>;
  stopPhonePreview?: () => Promise<{ ok: true }>;
  updateGetSettings?: () => Promise<{ auto: boolean; version: string; selfUpdate: boolean; enabled: boolean }>;
  updateSetAuto?: (auto: boolean) => Promise<{ ok: boolean }>;
  updateCheck?: () => Promise<{ ok: boolean }>;
  updateInstall?: () => Promise<{ ok: boolean }>;
  updateOpenPage?: () => Promise<void>;
  onUpdateEvent?: (cb: (e: UpdateEvent) => void) => () => void;
  platform?: string;
  licenseStatus?: () => Promise<import('../utils/license').LicenseState & { error?: string }>;
  licenseActivate?: (text: string) => Promise<{ ok: boolean; error?: string; status?: import('../utils/license').LicenseState }>;
  licenseRemove?: () => Promise<{ ok: boolean; status?: import('../utils/license').LicenseState }>;
  iosBuild?: (req: { html: string; title: string; slug: string; bundleId: string; version: string; build: number; orientation: 'landscape' | 'any'; icon?: Uint8Array }) => Promise<{ ok: boolean; canceled?: boolean; error?: string; filePath?: string; bytes?: number }>;
  gameTargets?: () => Promise<{ host: string; targets: GameTarget[] }>;
  exportGameTargets?: (payload: { targets: GameTarget[]; payload: SteamPackagePayload }) => Promise<{ ok: boolean; canceled?: boolean; error?: string; files?: { target: GameTarget; file: string; bytes: number }[] }>;
  exportSteamMulti?: (payload: { appId: string; depots: { target: GameTarget; depotId: string }[]; payload: SteamPackagePayload }) => Promise<{ ok: boolean; canceled?: boolean; error?: string; filePath?: string; bytes?: number }>;
  onGameExportProgress?: (cb: (e: { target: GameTarget; stage: 'download' | 'build'; percent: number }) => void) => () => void;
  androidCreateKey?: (payload: { commonName: string; organization?: string; password: string; suggestedName?: string }) => Promise<AndroidKeyResult>;
  androidPickKey?: () => Promise<AndroidKeyResult>;
  androidKeyInfo?: (path: string) => Promise<AndroidKeyResult>;
  androidExportCertificate?: (path: string) => Promise<SaveResult>;
  androidBuild?: (payload: {
    kind: 'apk' | 'aab'; html: string; title: string; slug: string; packageId: string; versionCode: number; versionName: string;
    orientation: 'landscape' | 'any'; icons: Record<string, Uint8Array>; test?: boolean; keyPath?: string; password?: string; installPage?: string;
    upload?: { serviceAccountPath: string; track: 'internal' | 'alpha' | 'beta' | 'production'; status: 'draft' | 'completed'; releaseNotes?: string; language?: string };
  }) => Promise<{ ok: boolean; canceled?: boolean; error?: string; detail?: string; filePath?: string; bytes?: number; urls?: string[]; uploaded?: { versionCode: number; track: string } }>;
  pickServiceAccount?: () => Promise<{ ok: boolean; canceled?: boolean; path?: string; email?: string; error?: string }>;
  serviceAccountInfo?: (path: string) => Promise<{ ok: boolean; path?: string; email?: string; error?: string }>;
  onPublishProgress?: (cb: (e: { step: string; info?: string }) => void) => () => void;
  exportSteamPackage: (payload: SteamPackagePayload) => Promise<SteamExportResult>;
  exportLocalLauncher: (payload: SteamPackagePayload) => Promise<SteamExportResult>;
  pickImage: () => Promise<ImagePickResult>;
  pickAudio: () => Promise<ImagePickResult>;
  getSteamStatus: () => Promise<SteamStatus>;
  loadWorkspaceAutosave: () => Promise<OpenResult>;
  saveWorkspaceAutosave: (json: string) => Promise<SaveResult & { bytes?: number }>;
  openWorkspaceFolder: () => Promise<SaveResult>;
  getSystemSpecs: () => Promise<SystemSpecs>;
  logError?: (kind: string, message: string) => void;
  openLogsFolder?: () => Promise<SaveResult>;
  saveBugReport?: (payload: { text: string; projectJson?: string; suggestedName?: string }) => Promise<SaveResult & { projectPath?: string }>;
  saveAutosaveSync?: (json: string) => boolean;
}

declare global {
  interface Window {
    indieForgeAPI?: IndieForgeAPI;
  }
}
