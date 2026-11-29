import nacl from "tweetnacl";
import { describe, expect, it } from "vitest";
import { authMessage, base58Decode, NONCE_TTL_MS, WalletAuth } from "../src/walletAuth.js";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58Encode(bytes: Uint8Array): string {
  const digits: number[] = [];
  for (const b of bytes) {
    let carry = b;
    for (let i = 0; i < digits.length; i++) { carry += digits[i]! * 256; digits[i] = carry % 58; carry = Math.floor(carry / 58); }
    while (carry > 0) { digits.push(carry % 58); carry = Math.floor(carry / 58); }
  }
  let s = "";
  for (const b of bytes) { if (b === 0) s += "1"; else break; }
  return s + digits.reverse().map((d) => ALPHABET[d]).join("");
}
const wallet = (n: number) => {
  const kp = nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(n));
  return { kp, pubkey: base58Encode(kp.publicKey) };
};
const sign = (kp: nacl.SignKeyPair, nonce: string) =>
  Buffer.from(nacl.sign.detached(authMessage(nonce), kp.secretKey)).toString("base64");
const make = () => { let n = 0; return new WalletAuth(() => `nonce-${++n}`); };

describe("WalletAuth", () => {
  it("base58 round trips a pubkey", () => {
    const { kp, pubkey } = wallet(1);
    expect(base58Decode(pubkey)).toEqual(kp.publicKey);
    expect(base58Decode("0OIl")).toBeNull();
  });

  it("accepts a valid signature", () => {
    const a = make(); const w = wallet(1);
    const { nonce, expiresAt } = a.issueNonce(w.pubkey, 1000);
    expect(expiresAt).toBe(1000 + NONCE_TTL_MS);
    expect(a.verify(w.pubkey, sign(w.kp, nonce), 2000)).toEqual({ ok: true });
  });

  it("rejects a replayed nonce", () => {
    const a = make(); const w = wallet(1);
    const { nonce } = a.issueNonce(w.pubkey, 0);
    const sig = sign(w.kp, nonce);
    expect(a.verify(w.pubkey, sig, 1).ok).toBe(true);
    expect(a.verify(w.pubkey, sig, 2)).toEqual({ ok: false, reason: "no_nonce" });
  });

  it("accepts at exactly 60 s and rejects at 60 s and 1 ms", () => {
    const w = wallet(1);
    const a = make();
    const n1 = a.issueNonce(w.pubkey, 0).nonce;
    expect(a.verify(w.pubkey, sign(w.kp, n1), NONCE_TTL_MS).ok).toBe(true);
    const n2 = a.issueNonce(w.pubkey, 0).nonce;
    expect(a.verify(w.pubkey, sign(w.kp, n2), NONCE_TTL_MS + 1)).toEqual({ ok: false, reason: "expired" });
  });

  it("rejects a signature from the wrong key", () => {
    const a = make(); const w = wallet(1); const other = wallet(2);
    const { nonce } = a.issueNonce(w.pubkey, 0);
    expect(a.verify(w.pubkey, sign(other.kp, nonce), 1)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("rejects a nonce issued for a different pubkey", () => {
    const a = make(); const w = wallet(1); const other = wallet(2);
    const { nonce } = a.issueNonce(w.pubkey, 0);
    expect(a.verify(other.pubkey, sign(other.kp, nonce), 1)).toEqual({ ok: false, reason: "no_nonce" });
  });

  it("rejects an unknown nonce", () => {
    const a = make(); const w = wallet(1);
    expect(a.verify(w.pubkey, sign(w.kp, "nonce-1"), 0)).toEqual({ ok: false, reason: "no_nonce" });
  });

  it("rejects a signature over the nonce without the domain prefix", () => {
    const a = make(); const w = wallet(1);
    const { nonce } = a.issueNonce(w.pubkey, 0);
    const raw = Buffer.from(nacl.sign.detached(new TextEncoder().encode(nonce), w.kp.secretKey)).toString("base64");
    expect(a.verify(w.pubkey, raw, 1).ok).toBe(false);
  });

  it("rejects malformed signatures and pubkeys", () => {
    const a = make(); const w = wallet(1);
    a.issueNonce(w.pubkey, 0);
    expect(a.verify(w.pubkey, "!!!", 1)).toEqual({ ok: false, reason: "bad_signature" });
    a.issueNonce("shortkey", 0);
    expect(a.verify("shortkey", sign(w.kp, "nonce-2"), 1)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("burns the nonce on a failed attempt", () => {
    const a = make(); const w = wallet(1); const other = wallet(2);
    const { nonce } = a.issueNonce(w.pubkey, 0);
    expect(a.verify(w.pubkey, sign(other.kp, nonce), 1).ok).toBe(false);
    expect(a.verify(w.pubkey, sign(w.kp, nonce), 2)).toEqual({ ok: false, reason: "no_nonce" });
  });

  it("a new nonce replaces the pending one", () => {
    const a = make(); const w = wallet(1);
    const first = a.issueNonce(w.pubkey, 0).nonce;
    const second = a.issueNonce(w.pubkey, 0).nonce;
    expect(second).not.toBe(first);
    expect(a.verify(w.pubkey, sign(w.kp, first), 1)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("binds a token to a pubkey", () => {
    const a = make(); const w = wallet(1);
    expect(a.pubkeyFor("tok")).toBeUndefined();
    a.bindToken("tok", w.pubkey);
    expect(a.pubkeyFor("tok")).toBe(w.pubkey);
    expect(a.pubkeyFor("tok")).toBe(w.pubkey);
    expect(a.pubkeyFor("other")).toBeUndefined();
  });
});
