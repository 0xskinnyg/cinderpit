import type { IpcMainLike } from "./main.js";
import { LobbyMap } from "./lobbyMap.js";
import type { SteamApi } from "./steam.js";

export const CREATE_LOBBY_CHANNEL = "cinderpit:create-lobby";
export const JOIN_LOBBY_CHANNEL = "cinderpit:join-lobby";

/** Answers the preload's synchronous lobby calls. The renderer is untrusted: bad arguments and Steam errors give `undefined`. */
export function registerLobbyIpc(ipcMain: IpcMainLike, steam: SteamApi, map: LobbyMap = new LobbyMap()): void {
  const answer = (event: unknown, fn: () => string | undefined): void => {
    let out: string | undefined;
    try { out = fn(); } catch { out = undefined; }
    (event as { returnValue?: unknown }).returnValue = out;
  };
  ipcMain.on(CREATE_LOBBY_CHANNEL, (event, roomCode) => {
    answer(event, () => {
      if (typeof roomCode !== "string") return undefined;
      map.lobbyFor(roomCode); // validates the room code before a Steam lobby is made
      const id = steam.createLobby();
      map.link(id, roomCode);
      return id;
    });
  });
  ipcMain.on(JOIN_LOBBY_CHANNEL, (event, lobbyId) => {
    answer(event, () => {
      if (typeof lobbyId !== "string") return undefined;
      const room = map.roomFor(lobbyId); // validates the id; unknown lobbies are not joined
      if (room === undefined) return undefined;
      steam.joinLobby(lobbyId);
      return room;
    });
  });
}
