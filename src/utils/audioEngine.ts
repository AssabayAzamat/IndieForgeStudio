import type { BuiltinSynthMood, MusicTrack } from '../types/game';

interface MoodPattern {
  notes: number[];
  stepMs: number;
  wave: OscillatorType;
  padFreq: number;
}

const MOOD_PATTERNS: Record<BuiltinSynthMood, MoodPattern> = {
  starlight: {
    notes: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 440.0],
    stepMs: 420,
    wave: 'sine',
    padFreq: 130.81,
  },
  village: {
    notes: [329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23, 392.0],
    stepMs: 360,
    wave: 'triangle',
    padFreq: 164.81,
  },
  mystery: {
    notes: [220.0, 261.63, 311.13, 293.66, 207.65, 246.94, 293.66, 220.0],
    stepMs: 480,
    wave: 'sine',
    padFreq: 110.0,
  },
  adventure: {
    notes: [293.66, 349.23, 440.0, 587.33, 523.25, 440.0, 392.0, 440.0],
    stepMs: 260,
    wave: 'triangle',
    padFreq: 146.83,
  },
  piano: {
    notes: [261.63, 392.0, 440.0, 349.23, 329.63, 392.0, 293.66, 261.63],
    stepMs: 520,
    wave: 'sine',
    padFreq: 130.81,
  },
  boss: {
    notes: [164.81, 196.0, 220.0, 233.08, 220.0, 196.0, 174.61, 164.81],
    stepMs: 210,
    wave: 'sawtooth',
    padFreq: 82.41,
  },
};

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private timerId: number | null = null;
  private customAudio: HTMLAudioElement | null = null;
  private currentTrackId: string | null = null;
  private muted = false;
  private volume = 0.35;
  private stepIdx = 0;

  private ensureContext(): AudioContext | null {
    try {
      if (!this.ctx) {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new Ctx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getCurrentTrackId(): string | null {
    return this.currentTrackId;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.customAudio) {
      this.customAudio.muted = muted;
    }
    if (muted) {
      this.stopSynthTimer();
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.customAudio) {
      this.customAudio.volume = this.volume;
    }
  }

  private stopSynthTimer(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public stop(): void {
    this.stopSynthTimer();
    if (this.customAudio) {
      this.customAudio.pause();
      this.customAudio.currentTime = 0;
      this.customAudio = null;
    }
    this.currentTrackId = null;
  }

  public playTrack(track?: MusicTrack | null): void {
    if (!track) {
      this.stop();
      return;
    }
    if (this.currentTrackId === track.id && (this.timerId !== null || this.customAudio)) {
      return;
    }

    this.stop();
    this.currentTrackId = track.id;

    if (track.source === 'custom' && track.customAudioDataUrl) {
      const audio = new Audio(track.customAudioDataUrl);
      audio.loop = true;
      audio.volume = this.volume;
      audio.muted = this.muted;
      audio.play().catch(() => {});
      this.customAudio = audio;
      return;
    }

    const mood = track.mood || 'starlight';
    const pattern = MOOD_PATTERNS[mood] || MOOD_PATTERNS.starlight;
    const stepMs = track.bpm
      ? Math.max(140, Math.min(800, Math.round(60000 / (track.bpm * 2))))
      : pattern.stepMs;
    this.stepIdx = 0;

    const triggerNote = () => {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const freq = pattern.notes[this.stepIdx % pattern.notes.length];
      this.stepIdx += 1;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = pattern.wave;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);

      const peak = mood === 'boss' ? this.volume * 0.14 : this.volume * 0.22;
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.002, peak), ctx.currentTime + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + stepMs / 1000);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + stepMs / 1000 + 0.03);
    };

    triggerNote();
    this.timerId = window.setInterval(triggerNote, stepMs);
  }
}

export const audioEngine = new StudioAudioEngine();
