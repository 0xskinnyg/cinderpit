/** Steam surface the desktop shell needs. The real steamworks.js binding goes behind this later. */
export class SteamError extends Error {
  constructor(readonly code: "init_failed" | "not_initialized" | "unknown_achievement" | "no_lobby", message: string) {
    super(message);
    this.name = "SteamError";
  }
}

export interface SteamPlayer {
  steamId: string;
  name: string;
}

export interface SteamApi {
  init(): void;
  localPlayer(): SteamPlayer;
  /** Returns true if newly unlocked, false if it was already unlocked. */
  unlockAchievement(id: string): boolean;
  createLobby(): string;
  joinLobby(id: string): void;
  leaveLobby(): void;
}

export interface FakeSteamOptions {
  failInit?: boolean;
  player?: SteamPlayer;
  knownAchievements?: readonly string[];
}

/** In-memory SteamApi for tests. */
export class FakeSteam implements SteamApi {
  initialized = false;
  unlocked = new Set<string>();
  lobby: string | null = null;
  private nextLobby = 1;
  constructor(private opts: FakeSteamOptions = {}) {}

  init(): void {
    if (this.opts.failInit) throw new SteamError("init_failed", "steam is not running");
    this.initialized = true;
  }
  private need(): void {
    if (!this.initialized) throw new SteamError("not_initialized", "steam not initialized");
  }
  localPlayer(): SteamPlayer {
    this.need();
    return this.opts.player ?? { steamId: "76561190000000001", name: "Player" };
  }
  unlockAchievement(id: string): boolean {
    this.need();
    if (this.opts.knownAchievements && !this.opts.knownAchievements.includes(id)) {
      throw new SteamError("unknown_achievement", `unknown achievement ${id}`);
    }
    if (this.unlocked.has(id)) return false;
    this.unlocked.add(id);
    return true;
  }
  createLobby(): string {
    this.need();
    this.lobby = String(109775240000000000n + BigInt(this.nextLobby++));
    return this.lobby;
  }
  joinLobby(id: string): void {
    this.need();
    this.lobby = id;
  }
  leaveLobby(): void {
    this.need();
    if (this.lobby === null) throw new SteamError("no_lobby", "not in a lobby");
    this.lobby = null;
  }
}
