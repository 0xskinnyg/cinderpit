# Decisions

1. **Browser first, Steam later.** Same bundle ships in Electron/Tauri. Fastest feedback loop, free distribution for playtests.
2. **Deterministic sim in its own package.** Enables server authority, replays, bots as plain inputs, and fast tests.
3. **Asciimage = render a soft picture, then asciify it.** Gives glow, gradients and animation that a tile-per-glyph map cannot, at the cost of a small offscreen canvas. Crisp overlay keeps text readable.
4. **7 spells in the slice, not 40.** Enough for aim, bait, reflect, escape and combo (lightning detonates fireball). The rest is data in M4.
5. **Warlock numbers kept, cooldowns scaled.** `cooldownScale` and `shrinkBase` are config so we can tune for a 3–5 minute match without losing the map's relative values.
6. **No Claude attribution in commits.** Owner's rule, all repos.
7. **Online before content.** A paid PvP game needs real matches first. Server-authoritative, JSON over WebSocket (debuggable, small snapshots), one process per set of rooms, scale by adding processes.
8. **Roboto works Cinderpit from a dedicated clone** with its own `roboto.toml`; one instance per project, all instances share the machine-wide budget.
