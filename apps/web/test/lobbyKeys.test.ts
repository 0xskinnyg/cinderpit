import { describe, expect, it } from "vitest";
import { lobbyKey } from "../src/lobbyKeys";
import { PRESETS } from "../src/lobbyModel";

const host = { isHost: true, hasSelection: false };
const guest = { isHost: false, hasSelection: false };

describe("lobbyKey bots", () => {
  it("+ and - are host only", () => {
    expect(lobbyKey("+", host)).toEqual({ type: "bots", delta: 1 });
    expect(lobbyKey("-", host)).toEqual({ type: "bots", delta: -1 });
    expect(lobbyKey("+", guest)).toBeNull();
    expect(lobbyKey("-", guest)).toBeNull();
  });
});

describe("lobbyKey", () => {
  it("A and D change skin", () => {
    expect(lobbyKey("a", guest)).toEqual({ type: "skin", dir: -1 });
    expect(lobbyKey("D", guest)).toEqual({ type: "skin", dir: 1 });
  });
  it("digits select a preset, out of range does nothing", () => {
    expect(lobbyKey("1", guest)).toEqual({ type: "select", index: 0 });
    expect(lobbyKey(String(PRESETS.length), guest)).toEqual({ type: "select", index: PRESETS.length - 1 });
    expect(lobbyKey(String(PRESETS.length + 1), guest)).toBeNull();
    expect(lobbyKey("0", guest)).toBeNull();
  });
  it("Enter confirms a pending selection before it starts", () => {
    expect(lobbyKey("Enter", { isHost: true, hasSelection: true })).toEqual({ type: "confirm" });
    expect(lobbyKey("Enter", { isHost: false, hasSelection: true })).toEqual({ type: "confirm" });
  });
  it("host starts with S or Enter", () => {
    expect(lobbyKey("s", host)).toEqual({ type: "start" });
    expect(lobbyKey("Enter", host)).toEqual({ type: "start" });
  });
  it("a non-host Start does nothing", () => {
    expect(lobbyKey("s", guest)).toBeNull();
    expect(lobbyKey("Enter", guest)).toBeNull();
  });
  it("Escape leaves; other keys are ignored", () => {
    expect(lobbyKey("Escape", guest)).toEqual({ type: "leave" });
    expect(lobbyKey("Shift", host)).toBeNull();
    expect(lobbyKey("x", host)).toBeNull();
  });
});
