export class LobbyMapError extends Error {
  constructor(readonly code: "invalid_lobby_id" | "invalid_room_code", message: string) {
    super(message);
    this.name = "LobbyMapError";
  }
}

const LOBBY_ID = /^[1-9][0-9]{0,19}$/;
const ROOM_CODE = /^[A-Z]{5}$/;
const MAX_U64 = 18446744073709551615n;

/** Bidirectional Steam lobby id <-> Cinderpit room code registry. */
export class LobbyMap {
  private byLobby = new Map<string, string>();
  private byRoom = new Map<string, string>();

  link(lobbyId: string, roomCode: string): void {
    if (!LOBBY_ID.test(lobbyId) || BigInt(lobbyId) > MAX_U64) throw new LobbyMapError("invalid_lobby_id", `invalid lobby id: ${lobbyId}`);
    if (!ROOM_CODE.test(roomCode)) throw new LobbyMapError("invalid_room_code", `invalid room code: ${roomCode}`);
    const oldRoom = this.byLobby.get(lobbyId);
    if (oldRoom !== undefined) this.byRoom.delete(oldRoom);
    const oldLobby = this.byRoom.get(roomCode);
    if (oldLobby !== undefined) this.byLobby.delete(oldLobby);
    this.byLobby.set(lobbyId, roomCode);
    this.byRoom.set(roomCode, lobbyId);
  }

  roomFor(lobbyId: string): string | undefined {
    if (!LOBBY_ID.test(lobbyId)) throw new LobbyMapError("invalid_lobby_id", `invalid lobby id: ${lobbyId}`);
    return this.byLobby.get(lobbyId);
  }

  lobbyFor(roomCode: string): string | undefined {
    if (!ROOM_CODE.test(roomCode)) throw new LobbyMapError("invalid_room_code", `invalid room code: ${roomCode}`);
    return this.byRoom.get(roomCode);
  }
}
