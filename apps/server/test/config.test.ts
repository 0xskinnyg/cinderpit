import { describe, expect, it } from "vitest";
import { ConfigError, parseConfig } from "../src/config.js";

describe("parseConfig", () => {
  it("applies defaults", () => {
    expect(parseConfig({})).toEqual({ port: 8080, maxRooms: 100, allowedOrigins: [], minStakeLamports: 10_000_000n, maxStakeLamports: 1_000_000_000n });
  });
  it("accepts PORT 0 and 65535", () => {
    expect(parseConfig({ PORT: "0" }).port).toBe(0);
    expect(parseConfig({ PORT: "65535" }).port).toBe(65535);
  });
  it.each(["65536", "-1", "abc", "", "80.5"])("rejects PORT %j", (p) => {
    expect(() => parseConfig({ PORT: p })).toThrow(ConfigError);
  });
  it.each(["0", "-3", "x", "1.5", ""])("rejects MAX_ROOMS %j", (m) => {
    expect(() => parseConfig({ MAX_ROOMS: m })).toThrow(ConfigError);
  });
  it("parses MAX_ROOMS", () => {
    expect(parseConfig({ MAX_ROOMS: "7" }).maxRooms).toBe(7);
  });
  it("parses the origin list, trimming and dropping blanks", () => {
    const c = parseConfig({ ALLOWED_ORIGINS: " https://a.example , https://b.example,, " });
    expect(c.allowedOrigins).toEqual(["https://a.example", "https://b.example"]);
  });
  it("parses stake limits", () => {
    const c = parseConfig({ MIN_STAKE_LAMPORTS: "5", MAX_STAKE_LAMPORTS: "50" });
    expect([c.minStakeLamports, c.maxStakeLamports]).toEqual([5n, 50n]);
  });
  it.each(["0", "-1", "x", "1.5", ""])("rejects MIN_STAKE_LAMPORTS %j", (m) => {
    expect(() => parseConfig({ MIN_STAKE_LAMPORTS: m })).toThrow(ConfigError);
  });
  it("rejects max below min and names the variable", () => {
    expect(() => parseConfig({ MIN_STAKE_LAMPORTS: "100", MAX_STAKE_LAMPORTS: "50" })).toThrow(
      /MAX_STAKE_LAMPORTS: MAX_STAKE_LAMPORTS must be at least MIN_STAKE_LAMPORTS/,
    );
  });
  it("error message names the variable and the problem", () => {
    expect(() => parseConfig({ PORT: "99999", MAX_ROOMS: "0" })).toThrow(
      /Invalid server configuration:[\s\S]*PORT: PORT must be between 0 and 65535[\s\S]*MAX_ROOMS: MAX_ROOMS must be a positive integer/,
    );
  });
});
