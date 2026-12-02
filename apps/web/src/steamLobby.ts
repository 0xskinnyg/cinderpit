// Steam lobby helpers. The steam object comes from the Electron preload and is undefined in a browser.
export interface SteamLobbyApi {
  available: boolean;
  createLobby?(roomCode: string): string | undefined;
  joinLobby?(lobbyId: string): string | undefined;
}

export type SteamJoin = { ok: true; code: string } | { ok: false; error: "steam_unavailable" | "unknown_lobby" };

/** Makes a Steam lobby for a room we host. Never throws: Steam is optional, so any failure gives undefined. */
export function announceRoom(steam: SteamLobbyApi | undefined, code: string): string | undefined {
  if (!steam?.available || !steam.createLobby) return undefined;
  try { return steam.createLobby(code); } catch { return undefined; }
}

/** Joins a Steam lobby and resolves the room code to connect to. */
export function resolveSteamJoin(steam: SteamLobbyApi | undefined, lobbyId: string): SteamJoin {
  if (!steam?.available || !steam.joinLobby) return { ok: false, error: "steam_unavailable" };
  let code: string | undefined;
  try { code = steam.joinLobby(lobbyId); } catch { code = undefined; }
  return code === undefined ? { ok: false, error: "unknown_lobby" } : { ok: true, code };
}
