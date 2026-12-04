use crate::errors::CinderpitError;
use crate::instructions::settle::move_lamports;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct LeaveMatch<'info> {
    #[account(mut, seeds = [MATCH_SEED, game.match_id.as_ref()], bump = game.bump)]
    pub game: Account<'info, Match>,
    #[account(mut)]
    pub player: Signer<'info>,
}

/// Gives the signer their stake back before the match is locked. The match stays open and keeps its
/// rent, even when the creator or the last player leaves.
pub fn leave_match_handler(ctx: Context<LeaveMatch>) -> Result<()> {
    let player = ctx.accounts.player.key();
    let m = &mut ctx.accounts.game;
    require!(m.state == MatchState::Open, CinderpitError::NotOpen);
    let seat = m.players.iter().position(|p| *p == player).ok_or(CinderpitError::NotJoined)?;
    // `remove` keeps the others in order, which `refund` relies on.
    m.players.remove(seat);
    let stake = m.stake;
    move_lamports(&m.to_account_info(), &ctx.accounts.player.to_account_info(), stake)
}
