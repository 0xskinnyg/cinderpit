import nacl from "tweetnacl";

export const NONCE_TTL_MS = 60_000;
export const AUTH_DOMAIN = "cinderpit-auth:v1:";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Decode base58 to bytes; null when a character is invalid. */
export function base58Decode(s: string): Uint8Array | null {
  const out: number[] = [];
  for (const ch of s) {
    let carry = ALPHABET.indexOf(ch);
    if (carry < 0) return null;
    for (let i = 0; i < out.length; i++) {
      carry += out[i]! * 58;
      out[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) { out.push(carry & 0xff); carry >>= 8; }
  }
  for (const ch of s) { if (ch === "1") out.push(0); else break; }
  return Uint8Array.from(out.reverse());
}

function base64Decode(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4 !== 0) return null;
  return Uint8Array.from(Buffer.from(s, "base64"));
}

/** The exact bytes a wallet must sign for a nonce. */
export function authMessage(nonce: string): Uint8Array {
  return new TextEncoder().encode(AUTH_DOMAIN + nonce);
}

export type VerifyResult = { ok: true } | { ok: false; reason: "no_nonce" | "expired" | "bad_signature" };

/**
 * Wallet sign-in core. No I/O: the clock (`nowMs`) and nonce source are injected.
 * One pending nonce per pubkey; a nonce is burned by its first verify attempt.
 */
export class WalletAuth {
  private pending = new Map<string, { nonce: string; expiresAt: number }>();
  private tokens = new Map<string, string>();

  constructor(private readonly newNonce: () => string) {}

  issueNonce(pubkey: string, nowMs: number): { nonce: string; expiresAt: number } {
    const entry = { nonce: this.newNonce(), expiresAt: nowMs + NONCE_TTL_MS };
    this.pending.set(pubkey, entry);
    return { ...entry };
  }

  /** `signature` is base64. Consumes the pubkey's nonce whether or not it verifies. */
  verify(pubkey: string, signature: string, nowMs: number): VerifyResult {
    const entry = this.pending.get(pubkey);
    if (!entry) return { ok: false, reason: "no_nonce" };
    this.pending.delete(pubkey);
    if (nowMs > entry.expiresAt) return { ok: false, reason: "expired" };
    const key = base58Decode(pubkey);
    const sig = base64Decode(signature);
    if (!key || key.length !== nacl.sign.publicKeyLength || !sig || sig.length !== nacl.sign.signatureLength) {
      return { ok: false, reason: "bad_signature" };
    }
    return nacl.sign.detached.verify(authMessage(entry.nonce), sig, key)
      ? { ok: true }
      : { ok: false, reason: "bad_signature" };
  }

  bindToken(token: string, pubkey: string): void { this.tokens.set(token, pubkey); }
  pubkeyFor(token: string): string | undefined { return this.tokens.get(token); }
}
