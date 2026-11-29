// Dev wallet: an ed25519 keypair kept in storage. Pure: storage and randomness are injected, nothing touches `window`.
import nacl from "tweetnacl";
import { CLUSTERS, type Cluster } from "@cinderpit/chain";

export const DEV_WALLET_STORAGE_KEY = "cinderpit.devWallet.seed";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class DevWalletClusterError extends Error {
  readonly kind = "dev_wallet_cluster";
  constructor(readonly cluster: string) {
    super(`dev wallet is not available on cluster "${cluster}"`);
  }
}

export interface DevWallet {
  readonly cluster: Cluster;
  readonly publicKey: Uint8Array;
  readonly address: string;
  signMessage(message: Uint8Array): Uint8Array;
  airdropRequest(lamports: number): AirdropRequest;
}

export interface AirdropRequest {
  jsonrpc: "2.0";
  id: 1;
  method: "requestAirdrop";
  params: [string, number];
}

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Encode(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits: number[] = [];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i]!;
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j]! << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = "1".repeat(zeros);
  for (let k = digits.length - 1; k >= 0; k--) out += ALPHABET[digits[k]!];
  return out;
}

const SEED_HEX = /^[0-9a-f]{64}$/;

function toHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

function fromHex(s: string): Uint8Array {
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/**
 * Loads the stored seed, or creates one from `randomBytes(32)` and stores it. Stored data that is not 64 hex
 * characters is treated as corrupt and replaced. Throws DevWalletClusterError unless the cluster is
 * localnet, devnet or testnet (checked against the runtime value, so a bad cast cannot get past it).
 */
export function createDevWallet(opts: {
  cluster: Cluster;
  storage: KeyValueStorage;
  randomBytes: (n: number) => Uint8Array;
}): DevWallet {
  const { cluster, storage, randomBytes } = opts;
  if (!CLUSTERS.includes(cluster)) throw new DevWalletClusterError(String(cluster));

  const stored = storage.getItem(DEV_WALLET_STORAGE_KEY);
  let seed: Uint8Array;
  if (stored !== null && SEED_HEX.test(stored)) {
    seed = fromHex(stored);
  } else {
    seed = randomBytes(32);
    if (seed.length !== 32) throw new RangeError("randomBytes must return 32 bytes");
    storage.setItem(DEV_WALLET_STORAGE_KEY, toHex(seed));
  }
  const kp = nacl.sign.keyPair.fromSeed(seed);
  const address = base58Encode(kp.publicKey);
  return {
    cluster,
    publicKey: kp.publicKey,
    address,
    signMessage: (message) => nacl.sign.detached(message, kp.secretKey),
    airdropRequest(lamports) {
      if (!Number.isSafeInteger(lamports) || lamports <= 0) throw new RangeError("lamports must be a positive integer");
      return { jsonrpc: "2.0", id: 1, method: "requestAirdrop", params: [address, lamports] };
    },
  };
}
