// Pure online-menu text entry and action mapping. No DOM, no I/O: main.ts feeds key names in.
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "./onlineFlow.js";
import { NAME_MAX, sanitizeName } from "./playerName.js";

export type MenuField = "main" | "name" | "code";

export interface OnlineMenu {
  field: MenuField;
  /** Raw name being edited; sanitised on commit. */
  name: string;
  code: string;
  error?: string;
}

export type MenuAction =
  | { type: "quickplay" }
  | { type: "create" }
  | { type: "join"; code: string }
  | { type: "saveName"; name: string }
  | { type: "cancel" };

export interface MenuResult { menu: OnlineMenu; action?: MenuAction }

export const openMenu = (name: string): OnlineMenu => ({ field: "main", name, code: "" });

export const isValidCode = (c: string): boolean =>
  c.length === ROOM_CODE_LENGTH && [...c].every((ch) => ROOM_CODE_ALPHABET.includes(ch));

const clean = (m: OnlineMenu): OnlineMenu => ({ field: m.field, name: m.name, code: m.code });

/** `key` is a KeyboardEvent.key value. */
export function menuKey(m: OnlineMenu, key: string): MenuResult {
  const base = clean(m);
  if (m.field === "main") {
    switch (key.toLowerCase()) {
      case "q": return { menu: base, action: { type: "quickplay" } };
      case "c": return { menu: base, action: { type: "create" } };
      case "j": return { menu: { ...base, field: "code", code: "" } };
      case "n": return { menu: { ...base, field: "name" } };
      case "escape": return { menu: base, action: { type: "cancel" } };
      default: return { menu: base };
    }
  }
  if (key === "Escape") return { menu: { ...base, field: "main", name: m.field === "name" ? sanitizeName(m.name) : m.name } };
  if (m.field === "name") {
    if (key === "Enter") {
      const name = sanitizeName(m.name);
      return { menu: { ...base, field: "main", name }, action: { type: "saveName", name } };
    }
    if (key === "Backspace") return { menu: { ...base, name: m.name.slice(0, -1) } };
    if (key.length === 1 && m.name.length < NAME_MAX) return { menu: { ...base, name: m.name + key } };
    return { menu: base };
  }
  // code field
  if (key === "Enter") {
    if (!isValidCode(m.code)) return { menu: { ...base, error: "bad_code" } };
    return { menu: base, action: { type: "join", code: m.code } };
  }
  if (key === "Backspace") return { menu: { ...base, code: m.code.slice(0, -1) } };
  const ch = key.toUpperCase();
  if (key.length === 1 && ROOM_CODE_ALPHABET.includes(ch) && m.code.length < ROOM_CODE_LENGTH) {
    return { menu: { ...base, code: m.code + ch } };
  }
  return { menu: base };
}
