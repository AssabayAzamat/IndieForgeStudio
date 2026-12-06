import type { SystemSpecs } from '../types/electron';

export type HardwarePerformanceMode = 'auto' | 'eco' | 'balanced' | 'ultra';
export type HardwareTier = 'eco' | 'balanced' | 'ultra';

export interface HardwareProfile {
  tier: HardwareTier;
  maxUndoSteps: number;
  autosaveDebounceMs: number;
  maxWeatherParticles: number;
  recommendedMaxSpriteSize: 24 | 32 | 64;
}

const TIER_PROFILES: Record<HardwareTier, HardwareProfile> = {
  // Minimum spec: 2 GB RAM, 2 cores — minimal undo & lightweight effects
  eco: {
    tier: 'eco',
    maxUndoSteps: 12,
    autosaveDebounceMs: 1200,
    maxWeatherParticles: 12,
    recommendedMaxSpriteSize: 24,
  },
  // Recommended spec: 4 GB RAM, 2-4 cores — crisp balance with small disk footprint
  balanced: {
    tier: 'balanced',
    maxUndoSteps: 30,
    autosaveDebounceMs: 700,
    maxWeatherParticles: 28,
    recommendedMaxSpriteSize: 32,
  },
  ultra: {
    tier: 'ultra',
    maxUndoSteps: 60,
    autosaveDebounceMs: 400,
    maxWeatherParticles: 50,
    recommendedMaxSpriteSize: 64,
  },
};

/**
 * Classifies the user's local PC hardware into a performance tier tuned for
 * 2 GB RAM minimum / 4 GB RAM recommended cross-platform desktop specs.
 */
export function resolveHardwareProfile(
  specs: SystemSpecs | null,
  preferredMode: HardwarePerformanceMode = 'auto',
): HardwareProfile {
  if (preferredMode !== 'auto') {
    return TIER_PROFILES[preferredMode];
  }
  const cores = specs?.cpuCores ?? navigator.hardwareConcurrency ?? 4;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const ramMb = specs?.totalRamMb ?? Math.round((nav.deviceMemory || 4) * 1024);

  if (ramMb > 6500 && cores >= 4) {
    return TIER_PROFILES.ultra;
  }
  if (ramMb <= 3072 || cores <= 2) {
    return TIER_PROFILES.eco;
  }
  return TIER_PROFILES.balanced;
}

/**
 * Formats byte count into human-readable KB/MB units.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
