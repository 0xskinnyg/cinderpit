// Pure cluster resolution and explorer links. No DOM, no env access: callers pass the env value in.
import { parseCluster, type Cluster, type ClusterError } from "@cinderpit/chain";

export type ResolveClusterResult = { ok: true; cluster: Cluster } | { ok: false; error: ClusterError };

/** `VITE_SOLANA_CLUSTER` value to a cluster. Unset or blank means `localnet`; anything off the allowlist is an error. */
export function resolveCluster(envValue: string | undefined): ResolveClusterResult {
  if (envValue === undefined || envValue === "") return { ok: true, cluster: "localnet" };
  return parseCluster(envValue);
}

export const LOCALNET_RPC_URL = "http://127.0.0.1:8899";

export type ExplorerKind = "tx" | "address";

/** Explorer link. localnet uses the custom-URL variant pointing at the local validator RPC. */
export function explorerUrl(
  cluster: Cluster,
  kind: ExplorerKind,
  id: string,
  localnetRpcUrl: string = LOCALNET_RPC_URL,
): string {
  const base = `https://explorer.solana.com/${kind}/${encodeURIComponent(id)}`;
  if (cluster === "localnet") return `${base}?cluster=custom&customUrl=${encodeURIComponent(localnetRpcUrl)}`;
  return `${base}?cluster=${cluster}`;
}
