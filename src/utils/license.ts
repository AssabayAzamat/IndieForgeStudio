// Editor licence state as the renderer sees it (main process verifies the signature, see electron/license.ts).
//   open — no licence key is configured in this build: everything is unlocked, no forced splash (development / self-built)
//   free — licensing is on and no licence is activated: exported games show "Made with IndieForge Studio"
//   pro  — a valid licence: the splash is optional
export type LicenseMode = 'open' | 'free' | 'pro';
export interface LicenseState { mode: LicenseMode; name?: string; plan?: string; id?: string; updatesUntil?: string }

let state: LicenseState = { mode: 'open' };
const listeners = new Set<(s: LicenseState) => void>();

export function getLicenseState(): LicenseState { return state; }
export function setLicenseState(s: LicenseState) { state = s; listeners.forEach((l) => l(s)); }
export function onLicenseChange(cb: (s: LicenseState) => void) { listeners.add(cb); return () => { listeners.delete(cb); }; }

/** Does an exported game show the "Made with IndieForge Studio" splash? */
export function madeWithSplash(projectChoice?: boolean): boolean {
  return state.mode === 'free' ? true : !!projectChoice;
}
