import { describe, expect, it } from "vitest";
import { announceRoom, lobbyIdFromSearch, resolveSteamJoin } from "../src/steamLobby.js";

describe("announceRoom", () => {
  it("does nothing without Steam", () => {
    expect(announceRoom(undefined, "ABCDE")).toBeUndefined();
    expect(announceRoom({ available: false, createLobby: () => "1" }, "ABCDE")).toBeUndefined();
    expect(announceRoom({ available: true }, "ABCDE")).toBeUndefined();
  });
  it("returns the lobby id", () => {
    expect(announceRoom({ available: true, createLobby: (c) => `id-${c}` }, "ABCDE")).toBe("id-ABCDE");
  });
  it("swallows a throwing bridge", () => {
    expect(announceRoom({ available: true, createLobby: () => { throw new Error("x"); } }, "ABCDE")).toBeUndefined();
  });
});

describe("resolveSteamJoin", () => {
  it("fails when Steam is unavailable", () => {
    expect(resolveSteamJoin(undefined, "5")).toEqual({ ok: false, error: "steam_unavailable" });
    expect(resolveSteamJoin({ available: false, joinLobby: () => "ABCDE" }, "5")).toEqual({ ok: false, error: "steam_unavailable" });
    expect(resolveSteamJoin({ available: true }, "5")).toEqual({ ok: false, error: "steam_unavailable" });
  });
  it("fails for an unknown lobby or a throwing bridge", () => {
    expect(resolveSteamJoin({ available: true, joinLobby: () => undefined }, "5")).toEqual({ ok: false, error: "unknown_lobby" });
    expect(resolveSteamJoin({ available: true, joinLobby: () => { throw new Error("x"); } }, "5")).toEqual({ ok: false, error: "unknown_lobby" });
  });
  it("resolves the room code", () => {
    expect(resolveSteamJoin({ available: true, joinLobby: () => "ABCDE" }, "5")).toEqual({ ok: true, code: "ABCDE" });
  });
});

describe("lobbyIdFromSearch", () => {
  it("reads a numeric lobby id", () => {
    expect(lobbyIdFromSearch("?lobby=109775241")).toBe("109775241");
  });
  it("rejects missing, empty, non-numeric and overlong ids", () => {
    expect(lobbyIdFromSearch("")).toBeUndefined();
    expect(lobbyIdFromSearch("?lobby=")).toBeUndefined();
    expect(lobbyIdFromSearch("?lobby=abc")).toBeUndefined();
    expect(lobbyIdFromSearch("?lobby=1&x=2")).toBe("1");
    expect(lobbyIdFromSearch(`?lobby=${"1".repeat(21)}`)).toBeUndefined();
  });
});
