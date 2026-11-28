import { describe, expect, it } from "vitest";
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, makeRoomCode } from "../src/roomCode.js";

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe("makeRoomCode", () => {
  it("is 5 letters from the alphabet, never a lookalike", () => {
    const rand = lcg(1);
    for (let i = 0; i < 500; i++) {
      const c = makeRoomCode(rand);
      expect(c).toHaveLength(ROOM_CODE_LENGTH);
      expect(c).toMatch(/^[A-Z]{5}$/);
      for (const ch of c) expect(ROOM_CODE_ALPHABET).toContain(ch);
      expect(c).not.toMatch(/[ILO]/);
    }
  });
  it("is deterministic for the same random source", () => {
    expect(makeRoomCode(lcg(42))).toBe(makeRoomCode(lcg(42)));
    expect(makeRoomCode(lcg(42))).not.toBe(makeRoomCode(lcg(43)));
  });
  it("handles the extremes of the random range", () => {
    expect(makeRoomCode(() => 0)).toBe("AAAAA");
    expect(makeRoomCode(() => 0.9999999)).toBe("ZZZZZ");
    expect(makeRoomCode(() => 1)).toBe("ZZZZZ");
  });
});
