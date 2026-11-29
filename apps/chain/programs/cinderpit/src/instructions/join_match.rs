use crate::errors::CinderpitError;
use crate::state::*;
use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

#[derive(Accounts)]
pub struct JoinMatch<'info> {
    #[account(mut, seeds = [MATCH_SEED, game.match_id.as_ref()], bump = game.bump)]
    pub game: Account<'info, Match>,
    #[account(mut)]
    pub player: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn join_match_handler(ctx: Context<JoinMatch>) -> Result<()> {
    let player = ctx.accounts.player.key();
    let (stake, state, full, joined) = {
        let m = &ctx.accounts.game;
        (m.stake, m.state, m.players.len() >= m.max_players as usize, m.players.contains(&player))
    };
    require!(state == MatchState::Open, CinderpitError::NotOpen);
    require!(!joined, CinderpitError::AlreadyJoined);
    require!(!full, CinderpitError::MatchFull);
    // Exact stake, moved into the match PDA.
    transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            Transfer { from: ctx.accounts.player.to_account_info(), to: ctx.accounts.game.to_account_info() },
        ),
        stake,
    )?;
    ctx.accounts.game.players.push(player);
    Ok(())
}
