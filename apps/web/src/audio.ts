// WebAudio synth. Only the small structural AudioLike interface is used, so tests pass a fake;
// only createAudioContext touches the real AudioContext.
import { SPELLS, type SpellId } from "@cinderpit/sim";
import type { Settings } from "./settings.js";

export interface ParamLike {
  value: number;
  setValueAtTime(v: number, t: number): unknown;
  linearRampToValueAtTime(v: number, t: number): unknown;
}
export interface NodeLike {
  connect(dest: unknown): unknown;
}
export interface OscLike extends NodeLike {
  type: string;
  frequency: ParamLike;
  start(t: number): void;
  stop(t: number): void;
}
export interface GainLike extends NodeLike {
  gain: ParamLike;
}
export interface AudioLike {
  readonly currentTime: number;
  readonly destination: unknown;
  createOscillator(): OscLike;
  createGain(): GainLike;
}

export type Wave = "sine" | "square" | "sawtooth" | "triangle";
export interface SfxDef {
  freq: number;
  wave: Wave;
  duration: number;
  gain: number;
}

export type SfxName = `cast_${SpellId}` | "hit" | "death" | "shield" | "countdown";

const CAST: Record<SpellId, SfxDef> = {
  fireball: { freq: 220, wave: "sawtooth", duration: 0.25, gain: 0.3 },
  lightning: { freq: 880, wave: "square", duration: 0.15, gain: 0.25 },
  meteor: { freq: 110, wave: "sawtooth", duration: 0.5, gain: 0.35 },
  blink: { freq: 660, wave: "sine", duration: 0.12, gain: 0.3 },
  boomerang: { freq: 330, wave: "triangle", duration: 0.2, gain: 0.3 },
  gravity: { freq: 80, wave: "sine", duration: 0.4, gain: 0.35 },
  reflect: { freq: 520, wave: "triangle", duration: 0.2, gain: 0.3 },
  scourge: { freq: 160, wave: "square", duration: 0.3, gain: 0.3 },
};

export const SFX: Readonly<Record<SfxName, SfxDef>> = {
  ...(Object.fromEntries(SPELLS.map((s) => [`cast_${s}`, CAST[s]])) as Record<`cast_${SpellId}`, SfxDef>),
  hit: { freq: 140, wave: "square", duration: 0.1, gain: 0.4 },
  death: { freq: 60, wave: "sawtooth", duration: 0.7, gain: 0.5 },
  shield: { freq: 740, wave: "sine", duration: 0.18, gain: 0.3 },
  countdown: { freq: 440, wave: "sine", duration: 0.2, gain: 0.3 },
};

export const MAX_VOICES = 8;

export type Volumes = Pick<Settings, "masterVolume" | "sfxVolume" | "muted">;

export interface Synth {
  /** Plays a sound; returns true if a voice was started. Unknown names, mute, zero volume and a full voice pool do nothing. */
  play(name: string): boolean;
}

export function createSynth(ctx: AudioLike, getVolumes: () => Volumes): Synth {
  let ends: number[] = [];
  return {
    play(name) {
      if (!Object.prototype.hasOwnProperty.call(SFX, name)) return false;
      const def = SFX[name as SfxName];
      const v = getVolumes();
      const level = v.masterVolume * v.sfxVolume;
      if (v.muted || !(level > 0)) return false;
      const now = ctx.currentTime;
      ends = ends.filter((e) => e > now);
      if (ends.length >= MAX_VOICES) return false;
      const end = now + def.duration;
      ends.push(end);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = def.wave;
      osc.frequency.setValueAtTime(def.freq, now);
      gain.gain.setValueAtTime(def.gain * level, now);
      gain.gain.linearRampToValueAtTime(0, end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(end);
      return true;
    },
  };
}

/** The only place that touches the real AudioContext. Returns null where WebAudio is unavailable. */
export function createAudioContext(): AudioLike | null {
  const g = globalThis as { AudioContext?: new () => AudioLike };
  return g.AudioContext ? new g.AudioContext() : null;
}
