import { describe, expect, it } from "vitest";
import { isValidCode, menuKey, openMenu, type OnlineMenu } from "../src/onlineMenu";
import { DEFAULT_NAME, NAME_MAX } from "../src/playerName";

const typeKeys = (m: OnlineMenu, keys: string): OnlineMenu => [...keys].reduce((acc, k) => menuKey(acc, k).menu, m);

describe("onlineMenu", () => {
  it("maps main keys to actions", () => {
    const m = openMenu("Ann");
    expect(menuKey(m, "q").action).toEqual({ type: "quickplay" });
    expect(menuKey(m, "C").action).toEqual({ type: "create" });
    expect(menuKey(m, "Escape").action).toEqual({ type: "cancel" });
    expect(menuKey(m, "x").action).toBeUndefined();
  });
  it("empty name falls back to the default on save", () => {
    const m = menuKey(openMenu(""), "n").menu;
    const r = menuKey(m, "Enter");
    expect(r.action).toEqual({ type: "saveName", name: DEFAULT_NAME });
    expect(r.menu.field).toBe("main");
  });
  it("edits and caps the name", () => {
    let m = menuKey(openMenu(""), "n").menu;
    m = typeKeys(m, "ab");
    m = menuKey(m, "Backspace").menu;
    expect(m.name).toBe("a");
    m = typeKeys(m, "z".repeat(60));
    expect(m.name).toHaveLength(NAME_MAX);
  });
  it("code entry uppercases, filters and caps", () => {
    let m = menuKey(openMenu("A"), "j").menu;
    m = typeKeys(m, "ab1ioc d!efg");
    expect(m.code).toBe("ABCDE");
  });
  it("rejects a malformed code and does not join", () => {
    let m = typeKeys(menuKey(openMenu("A"), "j").menu, "abc");
    const r = menuKey(m, "Enter");
    expect(r.action).toBeUndefined();
    expect(r.menu.error).toBe("bad_code");
    expect(isValidCode("ABC")).toBe(false);
  });
  it("joins with a valid code and clears the old error", () => {
    let m = typeKeys(menuKey(openMenu("A"), "j").menu, "abc");
    m = menuKey(m, "Enter").menu;
    m = typeKeys(m, "de");
    expect(m.error).toBeUndefined();
    expect(menuKey(m, "Enter").action).toEqual({ type: "join", code: "ABCDE" });
  });
  it("escape leaves a text field without cancelling the menu", () => {
    const m = menuKey(openMenu("A"), "j").menu;
    const r = menuKey(m, "Escape");
    expect(r.menu.field).toBe("main");
    expect(r.action).toBeUndefined();
  });
});

describe("onlineMenu name escape", () => {
  it("clearing the name then Escape leaves a sanitised name", () => {
    let m = menuKey(openMenu("Ann"), "n").menu;
    m = typeKeys(m, "\b");
    for (let i = 0; i < 5; i++) m = menuKey(m, "Backspace").menu;
    expect(m.name).toBe("");
    const r = menuKey(m, "Escape");
    expect(r.menu.field).toBe("main");
    expect(r.menu.name).toBe(DEFAULT_NAME);
  });
});
