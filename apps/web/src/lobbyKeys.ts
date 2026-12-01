// Pure key mapping for the online lobby. No DOM: main.ts feeds it `KeyboardEvent.key`.
import { PRESETS } from "./lobbyModel.js";

export type LobbyKeyAction =
  | { type: "skin"; dir: 1 | -1 }
  | { type: "select"; index: number }
  | { type: "confirm" }
  | { type: "bots"; delta: 1 | -1 }
  | { type: "start" }
  | { type: "leave" };

export interface LobbyKeyState {
  isHost: boolean;
  /** A preset is picked and waiting for Enter to confirm it. */
  hasSelection: boolean;
}

/** Returns the action for a key, or null. Only the host can start; Enter confirms a picked bet first. */
export function lobbyKey(key: string, st: LobbyKeyState): LobbyKeyAction | null {
  if (key === "Escape") return { type: "leave" };
  if (key === "Enter") return st.hasSelection ? { type: "confirm" } : st.isHost ? { type: "start" } : null;
  if (key.length !== 1) return null;
  const k = key.toLowerCase();
  if (k === "a") return { type: "skin", dir: -1 };
  if (k === "d") return { type: "skin", dir: 1 };
  if (k === "+" || k === "=") return st.isHost ? { type: "bots", delta: 1 } : null;
  if (k === "-" || k === "_") return st.isHost ? { type: "bots", delta: -1 } : null;
  if (k === "s") return st.isHost ? { type: "start" } : null;
  if (k >= "1" && k <= "9") {
    const index = Number(k) - 1;
    return index < PRESETS.length ? { type: "select", index } : null;
  }
  return null;
}
