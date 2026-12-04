use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("DQwaCiVHkaWMc9uiBgPE7f9nkmb3zkfEjVfwVmnj3Sx2");

#[program]
pub mod cinderpit {
    use super::*;

    pub fn initialize_config(ctx: Context<InitializeConfig>, authority: Pubkey, treasury: Pubkey, fee_bps: u16) -> Result<()> {
        initialize_config::initialize_config_handler(ctx, authority, treasury, fee_bps)
    }

    pub fn create_match(ctx: Context<CreateMatch>, match_id: [u8; 16], stake: u64, max_players: u8, settle_deadline: i64) -> Result<()> {
        create_match::create_match_handler(ctx, match_id, stake, max_players, settle_deadline)
    }

    pub fn join_match(ctx: Context<JoinMatch>) -> Result<()> {
        join_match::join_match_handler(ctx)
    }

    pub fn leave_match(ctx: Context<LeaveMatch>) -> Result<()> {
        leave_match::leave_match_handler(ctx)
    }

    pub fn lock_match(ctx: Context<LockMatch>) -> Result<()> {
        lock_match::lock_match_handler(ctx)
    }

    pub fn settle(ctx: Context<Settle>, winner: Pubkey, result_hash: [u8; 32]) -> Result<()> {
        settle::settle_handler(ctx, winner, result_hash)
    }

    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        refund::refund_handler(ctx)
    }
}
