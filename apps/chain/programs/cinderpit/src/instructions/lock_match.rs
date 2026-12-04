use crate::errors::CinderpitError;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct LockMatch<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = authority @ CinderpitError::WrongAuthority)]
    pub config: Account<'info, Config>,
    pub authority: Signer<'info>,
    #[account(mut, seeds = [MATCH_SEED, game.match_id.as_ref()], bump = game.bump)]
    pub game: Account<'info, Match>,
}

/// Closes the match to new players so it can be settled. No lamports move.
pub fn lock_match_handler(ctx: Context<LockMatch>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &mut ctx.accounts.game;
    require!(m.state == MatchState::Open, CinderpitError::NotOpen);
    require!(m.players.len() >= usize::from(MIN_PLAYERS), CinderpitError::NotEnoughPlayers);
    // The deadline second itself still counts; `refund` is for after it.
    require!(now <= m.settle_deadline, CinderpitError::DeadlinePassed);
    m.state = MatchState::Locked;
    Ok(())
}
