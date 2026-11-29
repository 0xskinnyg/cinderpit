# Economy: payout math

Implemented in `packages/chain/src/payout.ts` (`computePayouts`). Pure, bigint lamports, no I/O.
It takes fake bets today and will take the Solana pool later.

## Formula

Inputs: bets `b_i` (lamports, each > 0, one per player, all placed before the start) and the winner set `W`.

```
pool     = sum(b_i)                       over all players
fee      = floor(pool * 500 / 10000)      platform fee, 5%
revShare = floor(pool * 200 / 10000)      revenue share, 2%
net      = pool - fee - revShare
payout_w = floor(net * b_w / sum(b_v for v in W))     for each winner w
```

Rounding remainder `net - sum(payout_w)` is added to the first winner in `W` (input order).
Therefore `sum(payout_w) + fee + revShare == pool` exactly, always.

"The reward is relative to what the player bet": winners share the net pool in proportion to their own
bets. With one winner, that winner takes all of `net`. (Chosen interpretation; the task text was ambiguous.)

## Example

Bets a=1000, b=1000, winner a: pool 2000, fee 100, revShare 40, net 1860, a gets 1860.

Bets a=1, b=2, c=100, winners a and b: pool 103, fee 5, revShare 2, net 96, a gets 32, b gets 64.

## Errors (typed, never thrown)

`no_bets`, `bad_bet` (zero, negative, not bigint), `duplicate_player`, `no_winners`, `unknown_winner`,
`duplicate_winner`, `bad_bps` (negative, not bigint, or fee + revShare over 10000).

## Open point for the owner

SPEC 7.4 caps the on-chain `Config.fee_bps` at 500 bps. The platform fee here is exactly 500 bps, which
fits, but the 2% revenue share is a second cut on top (7% total). The on-chain program and SPEC 7.4 must
be updated by the owner if the revenue share is to be paid through the program. `SPEC.md` was not changed.
