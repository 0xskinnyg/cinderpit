# Solana runbook

Wagered matches (SPEC 7.4) use test SOL only. Allowed clusters: `localnet`, `devnet`, `testnet`. **Mainnet is never
allowed**: `parseCluster` in `packages/chain` rejects anything else, and nothing here should be bent around that.

## 1. Tools to install

| Tool | Install | Check |
| --- | --- | --- |
| Rust (stable) | `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \| sh` | `rustc --version`, `cargo --version` |
| Solana CLI (Agave) | follow https://solana.com/docs/intro/installation, then add `~/.local/share/solana/install/active_release/bin` to `PATH` | `solana --version`, `solana-test-validator --version` |
| Anchor (via `avm`) | `cargo install --git https://github.com/coral-xyz/anchor avm --force`, then `avm install latest && avm use latest` | `anchor --version` |
| Node and pnpm | already required by the repo | `pnpm --version` |

Pick an Anchor version that matches the Solana CLI; the program (C3) pins the exact versions in `apps/chain`.

## 2. Keys

Create a wallet for local use. Never commit a keypair and never log one (SPEC 7.4).

```sh
solana-keygen new --outfile ~/.config/solana/cinderpit-dev.json
solana config set --keypair ~/.config/solana/cinderpit-dev.json
```

The server's settle authority key is read from `SETTLE_KEYPAIR_PATH`. It should hold only enough SOL for fees.

## 3. Start a local validator

```sh
solana config set --url localhost
solana-test-validator --reset          # leave running in its own terminal; ledger goes to ./test-ledger
```

`test-ledger/` must stay out of git.

## 4. Airdrop test SOL

```sh
solana airdrop 10                          # to the configured keypair
solana airdrop 2 <PUBKEY>                  # to another wallet
solana balance <PUBKEY>
```

On devnet and testnet airdrops are rate limited. If one fails, retry with a smaller amount or later; the web
client's dev wallet has an airdrop button for devnet.

## 5. Switch clusters

```sh
solana config set --url localhost   # localnet
solana config set --url devnet
solana config set --url testnet
solana config get                   # confirm before sending anything
```

Do not set `mainnet-beta`. The web client picks the cluster from `VITE_SOLANA_CLUSTER` (default `localnet`);
valid values are `localnet`, `devnet`, `testnet`. Deploy with `anchor deploy --provider.cluster <cluster>`
from `apps/chain` with the same three names.

## 6. Account layout (SPEC 7.4)

- **`Config`**: settle authority, fee in basis points (capped at 500), treasury.
- **`Match`** PDA, seeds `["match", match_id]` (`match_id` is a u64, little-endian, see `matchAddress` in
  `packages/chain`): stake in lamports, 2 to 6 players, state (`Open`, `Locked`, `Settled`, `Cancelled`),
  a settle deadline, a result hash.

## 7. Instructions (SPEC 7.4)

| Instruction | Who | Effect |
| --- | --- | --- |
| `create_match` | creator | opens a `Match` with stake and player limits |
| `join_match` | player | deposits the exact stake, once per player |
| `leave_match` | player | withdraws the stake, only before lock |
| `lock_match` | settle authority only | moves `Open` to `Locked`; needs 2 or more players and the deadline not passed |
| `settle(winner, result_hash)` | settle authority only | pays the winner, pays the fee, closes accounts |
| `refund` | anyone | after the deadline, if not settled, returns stakes |

Invariants: exact stake, no double join, winner is a member, settle once, lamports conserved
(pot = payout + fee), accounts closed after payout.

## 8. What is tested where

| Layer | Where | How | In `pnpm test` |
| --- | --- | --- | --- |
| Program rules and invariants | `apps/chain` (Rust) | in-process (litesvm or program-test), no network | no; run by `scripts/check-chain.mjs` (`cargo test`) |
| Cluster allowlist, pot and fee math, PDA derivation, instruction builders, decoders | `packages/chain` | vitest, no I/O | yes |
| Server settler and room flow | `apps/server` | vitest with a fake `Settler`, loopback only | yes |
| Live airdrop and devnet end to end | `apps/chain/scripts/` | real validator or devnet | **no**, run by hand |

`scripts/check-chain.mjs`: if `apps/chain/Cargo.toml` does not exist it prints a skip line and exits 0; if it
exists and `cargo` is missing it fails; otherwise it runs `cargo test` in `apps/chain`.

## 9. Wiring the check (needs a person)

`roboto.toml` is protected, so the pipeline cannot edit it. A person must add `node scripts/check-chain.mjs`
to the checks list there.

## 10. Regenerating the TypeScript fixtures

`packages/chain/test/fixtures/chain.json` holds the instruction data, account metas and `Config`/`Match` account
bytes written by `apps/chain/programs/cinderpit/tests/fixtures.rs`. `cargo test` fails if the committed file is
stale. After changing the program, run `cd apps/chain && CINDERPIT_WRITE_FIXTURES=1 cargo test --test fixtures`
and commit the result. The `packages/chain` tests compare the builders and decoders against it byte for byte.

## 11. Local end to end (partial)

```sh
pnpm e2e:local
```

Needs `solana-test-validator` and `cargo build-sbf` (section 1) and free port 8899. The script (`apps/chain/scripts/e2e-local.ts`) refuses any cluster but `localnet`, builds the program, starts a validator on a
temp ledger with the program preloaded at its declared id, airdrops 10 SOL to an authority and two players
(throwaway in-memory keys), and always stops the validator and deletes the ledger. **The 2-player wagered match and
the winner balance check (pot minus fee) are pending**: the pure check (`checkPayout`) exists in
`e2e-lib.ts` but is not yet wired in. Not part of `pnpm test`.

## 6. Devnet deploy (C10)

Needs the Solana CLI and a built program (`cd apps/chain && cargo build-sbf`). Uses your CLI keypair
(`SOLANA_KEYPAIR_PATH`, default `~/.config/solana/id.json`); the script only uses the path and prints the public key.

```sh
solana config set --url devnet
pnpm devnet        # airdrops 2 SOL if the balance is low, then runs `solana program deploy`
```

The script refuses any cluster except devnet. It retries the airdrop with backoff (2 s doubling, 5 attempts).
If the faucet is rate limited it does not fail: it prints advice and carries on. Then either:

- request test SOL at https://faucet.solana.com for the authority address and run `pnpm devnet` again, or
- wait a while (limits reset over time) and run it again.

Check the deployment with `solana program show <PROGRAM_ID> --url devnet`.

### Verified program id

Program id in source (`declare_id!`): `DQwaCiVHkaWMc9uiBgPE7f9nkmb3zkfEjVfwVmnj3Sx2`.

Devnet verified program id: **TODO, fill in after a person has run `pnpm devnet` and confirmed it with
`solana program show`.** The first devnet match is a follow-up.
