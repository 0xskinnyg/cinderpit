export type Cluster = "localnet" | "devnet" | "testnet";

export const CLUSTERS: readonly Cluster[] = ["localnet", "devnet", "testnet"];

export type ClusterError = { kind: "unsupported_cluster"; input: string };
export type ClusterResult = { ok: true; cluster: Cluster } | { ok: false; error: ClusterError };

/** Exact-match allowlist. mainnet-beta, case variants, whitespace and anything else are rejected. */
export function parseCluster(text: string): ClusterResult {
  const hit = CLUSTERS.find((c) => c === text);
  if (hit !== undefined) return { ok: true, cluster: hit };
  return { ok: false, error: { kind: "unsupported_cluster", input: String(text) } };
}
