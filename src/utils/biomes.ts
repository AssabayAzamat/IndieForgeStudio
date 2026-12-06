import type { GameScene, TimeOfDay, WeatherType } from '../types/game';

export type BiomeKey = 'citadel' | 'sunset' | 'meadow' | 'cyber' | 'ruins';

/** Ready background looks for scenes (sky, ground, weather, silhouette). Shared by the scene and plot editors and templates. */
export const BIOMES: {
  key: BiomeKey;
  timeOfDay: TimeOfDay;
  skyTop: string;
  skyBottom: string;
  groundColor: string;
  weather: WeatherType;
  accentProp: GameScene['atmosphere']['accentProp'];
}[] = [
  { key: 'citadel', timeOfDay: 'night', skyTop: '#090d1f', skyBottom: '#312e81', groundColor: '#1e293b', weather: 'stars', accentProp: 'city' },
  { key: 'sunset', timeOfDay: 'sunset', skyTop: '#3b0764', skyBottom: '#ea580c', groundColor: '#14532d', weather: 'fireflies', accentProp: 'forest' },
  { key: 'meadow', timeOfDay: 'day', skyTop: '#0284c7', skyBottom: '#7dd3fc', groundColor: '#15803d', weather: 'none', accentProp: 'mountains' },
  { key: 'cyber', timeOfDay: 'neon', skyTop: '#020617', skyBottom: '#0f766e', groundColor: '#1e1b4b', weather: 'rain', accentProp: 'city' },
  { key: 'ruins', timeOfDay: 'night', skyTop: '#0f172a', skyBottom: '#334155', groundColor: '#1e293b', weather: 'snow', accentProp: 'ruins' },
];
