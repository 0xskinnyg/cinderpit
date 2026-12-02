interface ImportMeta { readonly env: { readonly VITE_SERVER_URL?: string } }

interface Window {
  /** Present only inside the Electron shell. */
  cinderpit?: {
    platform: string;
    steam: { available: boolean; reportMatch(result: { won: boolean; kills?: number; deaths?: number }): void;
      createLobby?(roomCode: string): string | undefined;
      joinLobby?(lobbyId: string): string | undefined;
    };
  };
}
