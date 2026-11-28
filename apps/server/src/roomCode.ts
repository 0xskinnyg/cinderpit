/** Uppercase letters without lookalikes (no I, O, L). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const ROOM_CODE_LENGTH = 5;

/** `rand` returns a float in [0, 1), like Math.random. Injected so this stays deterministic. */
export function makeRoomCode(rand: () => number): string {
  let out = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const idx = Math.min(ROOM_CODE_ALPHABET.length - 1, Math.floor(rand() * ROOM_CODE_ALPHABET.length));
    out += ROOM_CODE_ALPHABET[idx];
  }
  return out;
}
