import { describe, expect, it } from "vitest";
import { SPELLS } from "@cinderpit/sim";
import { MAX_VOICES, SFX, createSynth, type AudioLike, type Volumes } from "../src/audio.js";

interface Rec { type: string; freq: number; start: number; stop: number; peak: number; connected: unknown[] }

function fake() {
  const recs: Rec[] = [];
  const dest = { dest: true };
  const ctx = {
    currentTime: 0,
    destination: dest,
    createOscillator() {
      const rec: Rec = { type: "", freq: 0, start: -1, stop: -1, peak: -1, connected: [] };
      recs.push(rec);
      return {
        get type() { return rec.type; }, set type(t: string) { rec.type = t; },
        frequency: { value: 0, setValueAtTime: (v: number) => { rec.freq = v; }, linearRampToValueAtTime() {} },
        start: (t: number) => { rec.start = t; },
        stop: (t: number) => { rec.stop = t; },
        connect(d: unknown) { rec.connected.push("gain"); return d; },
      };
    },
    createGain() {
      const idx = recs.length - 1;
      return {
        gain: { value: 0, setValueAtTime: (v: number) => { recs[idx]!.peak = v; }, linearRampToValueAtTime() {} },
        connect(d: unknown) { recs[idx]!.connected.push(d); return d; },
      };
    },
  };
  return { ctx: ctx as AudioLike & { currentTime: number }, recs, dest };
}

const vol = (o: Partial<Volumes> = {}): Volumes => ({ masterVolume: 1, sfxVolume: 1, muted: false, ...o });

describe("synth", () => {
  it("schedules each sound with its table values", () => {
    for (const name of Object.keys(SFX) as (keyof typeof SFX)[]) {
      const { ctx, recs, dest } = fake();
      const s = createSynth(ctx, () => vol());
      expect(s.play(name)).toBe(true);
      const d = SFX[name];
      expect(recs).toHaveLength(1);
      expect(recs[0]).toMatchObject({ type: d.wave, freq: d.freq, start: 0, stop: d.duration, peak: d.gain });
      expect(recs[0]!.connected).toContain(dest);
    }
  });
  it("has a cast sound per spell", () => {
    for (const sp of SPELLS) expect(SFX[`cast_${sp}`]).toBeDefined();
  });
  it("plays nothing when muted or volume is 0", () => {
    for (const v of [vol({ muted: true }), vol({ masterVolume: 0 }), vol({ sfxVolume: 0 })]) {
      const { ctx, recs } = fake();
      expect(createSynth(ctx, () => v).play("hit")).toBe(false);
      expect(recs).toHaveLength(0);
    }
  });
  it("scales gain by master and sfx volume", () => {
    const { ctx, recs } = fake();
    createSynth(ctx, () => vol({ masterVolume: 0.5, sfxVolume: 0.5 })).play("hit");
    expect(recs[0]!.peak).toBeCloseTo(SFX.hit.gain * 0.25);
  });
  it("reads volumes at play time", () => {
    const { ctx, recs } = fake();
    let v = vol({ muted: true });
    const s = createSynth(ctx, () => v);
    s.play("hit");
    v = vol();
    s.play("hit");
    expect(recs).toHaveLength(1);
  });
  it("ignores unknown names, including prototype keys", () => {
    const { ctx, recs } = fake();
    const s = createSynth(ctx, () => vol());
    expect(s.play("nope")).toBe(false);
    expect(s.play("toString")).toBe(false);
    expect(recs).toHaveLength(0);
  });
  it("caps polyphony and frees voices when they end", () => {
    const { ctx, recs } = fake();
    const s = createSynth(ctx, () => vol());
    for (let i = 0; i < MAX_VOICES + 3; i++) s.play("death");
    expect(recs).toHaveLength(MAX_VOICES);
    ctx.currentTime = SFX.death.duration + 0.01;
    expect(s.play("death")).toBe(true);
    expect(recs).toHaveLength(MAX_VOICES + 1);
  });
});
