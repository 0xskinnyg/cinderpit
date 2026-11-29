use crate::errors::CinderpitError;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(init, payer = payer, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn initialize_config_handler(ctx: Context<InitializeConfig>, authority: Pubkey, treasury: Pubkey, fee_bps: u16) -> Result<()> {
    require!(fee_bps <= MAX_FEE_BPS, CinderpitError::FeeTooHigh);
    let c = &mut ctx.accounts.config;
    c.authority = authority;
    c.treasury = treasury;
    c.fee_bps = fee_bps;
    c.bump = ctx.bumps.config;
    Ok(())
}
