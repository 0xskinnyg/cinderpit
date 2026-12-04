use crate::errors::CinderpitError;
use crate::state::*;
use anchor_lang::prelude::*;

const BPS_DENOM: u128 = 10_000;

/// The lasting record of a result: the `Match` account is closed by the same instruction.
#[event]
pub struct MatchSettled {
    pub match_id: [u8; 16],
    pub winner: Pubkey,
    pub result_hash: [u8; 32],
    pub payout: u64,
    pub fee: u64,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = authority @ CinderpitError::WrongAuthority)]
    pub config: Account<'info, Config>,
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [MATCH_SEED, game.match_id.as_ref()],
        bump = game.bump,
        has_one = creator @ CinderpitError::WrongCreator,
        close = creator
    )]
    pub game: Account<'info, Match>,
    /// CHECK: only receives lamports; the handler checks it is the named winner and a member.
    #[account(mut)]
    pub winner_account: UncheckedAccount<'info>,
    /// CHECK: only receives lamports; the address is checked against the config.
    #[account(mut, address = config.treasury @ CinderpitError::WrongTreasury)]
    pub treasury: UncheckedAccount<'info>,
    /// CHECK: paid the match rent and gets it back; checked by `has_one` on `game`.
    #[account(mut)]
    pub creator: UncheckedAccount<'info>,
}

/// Same rounding as `potAndFee` in `packages/chain`: the fee is floored and capped.
fn pot_and_fee(stake: u64, players: usize, fee_bps: u16) -> Option<(u64, u64)> {
    let pot = stake.checked_mul(u64::try_from(players).ok()?)?;
    let bps = u128::from(fee_bps.min(MAX_FEE_BPS));
    let fee = u128::from(pot).checked_mul(bps)? / BPS_DENOM;
    Some((pot, u64::try_from(fee).ok()?))
}

pub(crate) fn move_lamports(from: &AccountInfo, to: &AccountInfo, amount: u64) -> Result<()> {
    let left = from.lamports().checked_sub(amount).ok_or(CinderpitError::Overflow)?;
    **from.try_borrow_mut_lamports()? = left;
    let total = to.lamports().checked_add(amount).ok_or(CinderpitError::Overflow)?;
    **to.try_borrow_mut_lamports()? = total;
    Ok(())
}

pub fn settle_handler(ctx: Context<Settle>, winner: Pubkey, result_hash: [u8; 32]) -> Result<()> {
    let m = &ctx.accounts.game;
    require!(m.state == MatchState::Locked, CinderpitError::NotLocked);
    require!(m.players.contains(&winner), CinderpitError::WinnerNotPlayer);
    require_keys_eq!(ctx.accounts.winner_account.key(), winner, CinderpitError::WinnerMismatch);

    let (pot, fee) = pot_and_fee(m.stake, m.players.len(), ctx.accounts.config.fee_bps).ok_or(CinderpitError::Overflow)?;
    let payout = pot.checked_sub(fee).ok_or(CinderpitError::Overflow)?;
    let match_id = m.match_id;

    let game = ctx.accounts.game.to_account_info();
    move_lamports(&game, &ctx.accounts.winner_account.to_account_info(), payout)?;
    move_lamports(&game, &ctx.accounts.treasury.to_account_info(), fee)?;
    // What is left (the rent) goes to the creator when Anchor closes the account.
    emit!(MatchSettled { match_id, winner, result_hash, payout, fee });
    Ok(())
}
