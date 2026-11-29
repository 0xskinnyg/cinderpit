use crate::errors::CinderpitError;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(Accounts)]
#[instruction(match_id: [u8; 16])]
pub struct CreateMatch<'info> {
    #[account(init, payer = creator, space = 8 + Match::INIT_SPACE, seeds = [MATCH_SEED, match_id.as_ref()], bump)]
    pub game: Account<'info, Match>,
    #[account(mut)]
    pub creator: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn create_match_handler(ctx: Context<CreateMatch>, match_id: [u8; 16], stake: u64, max_players: u8, settle_deadline: i64) -> Result<()> {
    require!(stake > 0, CinderpitError::ZeroStake);
    require!((MIN_PLAYERS..=MAX_PLAYERS).contains(&max_players), CinderpitError::InvalidPlayerCount);
    let m = &mut ctx.accounts.game;
    m.match_id = match_id;
    m.creator = ctx.accounts.creator.key();
    m.stake = stake;
    m.max_players = max_players;
    m.players = Vec::new();
    m.state = MatchState::Open;
    m.settle_deadline = settle_deadline;
    m.result_hash = [0u8; 32];
    m.bump = ctx.bumps.game;
    Ok(())
}
