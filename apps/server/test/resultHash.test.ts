import { describe, expect, it } from "vitest";
import { canonicalJson, resultHash } from "../src/resultHash.js";

const base = { seed: 7, cfg: { a: 1, b: [1, 2] }, inputs: [{ t: 1, d: "x" }] };

describe("resultHash", () => {
  it("matches a known-answer vector", () => {
    expect(canonicalJson({ seed: 1, cfg: { b: 2, a: 1 }, inputs: [] })).toBe('{"cfg":{"a":1,"b":2},"inputs":[],"seed":1}');
    expect(resultHash({ seed: 1, cfg: { b: 2, a: 1 }, inputs: [] })).toBe(
      "9f1db2cb45c11f04e2ba07a604c1eb4f1f9229167119ca359d6b969b5bbeaf84",
    );
  });
  it("is stable and key-order independent", () => {
    expect(resultHash(base)).toBe(resultHash({ inputs: [{ d: "x", t: 1 }], cfg: { b: [1, 2], a: 1 }, seed: 7 }));
  });
  it("changes when any part changes", () => {
    const h = resultHash(base);
    expect(resultHash({ ...base, seed: 8 })).not.toBe(h);
    expect(resultHash({ ...base, cfg: { a: 2, b: [1, 2] } })).not.toBe(h);
    expect(resultHash({ ...base, inputs: [] })).not.toBe(h);
  });
  it("rejects non-finite numbers", () => {
    expect(() => resultHash({ ...base, seed: NaN })).toThrow();
  });
  it("throws for unsupported types", () => {
    expect(() => canonicalJson(1n)).toThrow();
    expect(() => canonicalJson(() => 1)).toThrow();
    expect(() => canonicalJson(Symbol("s"))).toThrow();
  });
  it("drops undefined members and encodes undefined array items as null", () => {
    expect(canonicalJson({ a: undefined, b: 1 })).toBe(canonicalJson({ b: 1 }));
    expect(canonicalJson([undefined])).toBe("[null]");
  });
});
