import { ACHIEVEMENTS } from "./achievements.js";
import { SteamError, type SteamApi, type SteamPlayer } from "./steam.js";

/**
 * Minimal structural type of the steamworks.js client the shell uses.
 * Kept structural so this file never imports `steamworks.js` (tests and the web bundle stay clean).
 */
export interface SteamworksClient {
  localplayer: {
    getName(): string;
    getSteamId(): { steamId64: bigint | string };
  };
  achievement: {
    activate(name: string): boolean;
    isActivated(name: string): boolean;
  };
  matchmaking: {
    createLobby(): { id: bigint | string };
    joinLobby(id: string): void;
    leave(id: string): void;
  };
}

export interface SteamworksModule {
  init(appId?: number): SteamworksClient;
}

export interface RealSteamOptions {
  /** Does the real `require("steamworks.js")`. Injected by main.ts. */
  loadSteamworks: () => SteamworksModule;
  appId?: number;
  knownAchievements?: readonly string[];
}

/** SteamApi backed by steamworks.js. */
export class RealSteam implements SteamApi {
  private client: SteamworksClient | null = null;
  private lobby: string | null = null;

  constructor(private opts: RealSteamOptions) {}

  init(): void {
    try {
      this.client = this.opts.loadSteamworks().init(this.opts.appId);
    } catch (e) {
      this.client = null;
      throw new SteamError("init_failed", `steam init failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private need(): SteamworksClient {
    if (!this.client) throw new SteamError("not_initialized", "steam not initialized");
    return this.client;
  }

  localPlayer(): SteamPlayer {
    const c = this.need();
    return { steamId: String(c.localplayer.getSteamId().steamId64), name: c.localplayer.getName() };
  }

  unlockAchievement(id: string): boolean {
    const c = this.need();
    if (!(this.opts.knownAchievements ?? ACHIEVEMENTS).includes(id)) {
      throw new SteamError("unknown_achievement", `unknown achievement ${id}`);
    }
    if (c.achievement.isActivated(id)) return false;
    return c.achievement.activate(id);
  }

  createLobby(): string {
    const c = this.need();
    this.lobby = String(c.matchmaking.createLobby().id);
    return this.lobby;
  }

  joinLobby(id: string): void {
    this.need().matchmaking.joinLobby(id);
    this.lobby = id;
  }

  leaveLobby(): void {
    const c = this.need();
    if (this.lobby === null) throw new SteamError("no_lobby", "not in a lobby");
    c.matchmaking.leave(this.lobby);
    this.lobby = null;
  }
}
