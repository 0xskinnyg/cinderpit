use crate::errors::CinderpitError;
use crate::instructions::settle::move_lamports;
use crate::state::*;
use anchor_lang::prelude::*;

/// No signer: anyone may send this. The remaining accounts are every player in `Match.players`,
/// writable and in that order.
#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(
        mut,
        seeds = [MATCH_SEED, game.match_id.as_ref()],
        bump = game.bump,
        has_one = creator @ CinderpitError::WrongCreator,
        close = creator
    )]
    pub game: Account<'info, Match>,
    /// CHECK: paid the match rent and gets it back; checked by `has_one` on `game`.
    #[account(mut)]
    pub creator: UncheckedAccount<'info>,
}

/// Gives every player their stake back, with no fee, once the settle deadline has passed.
pub fn refund_handler(ctx: Context<Refund>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &ctx.accounts.game;
    require!(matches!(m.state, MatchState::Open | MatchState::Locked), CinderpitError::NotRefundable);
    // Strictly after: the deadline second still belongs to `lock_match`.
    require!(now > m.settle_deadline, CinderpitError::DeadlineNotPassed);
    require!(ctx.remaining_accounts.len() == m.players.len(), CinderpitError::WrongPlayerAccounts);

    let game = m.to_account_info();
    for (player, account) in m.players.iter().zip(ctx.remaining_accounts) {
        require_keys_eq!(account.key(), *player, CinderpitError::WrongPlayerAccounts);
        move_lamports(&game, account, m.stake)?;
    }
    // What is left (the rent) goes to the creator when Anchor closes the account.
    Ok(())
}
