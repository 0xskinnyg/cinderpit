use anchor_lang::prelude::*;

pub const MAX_FEE_BPS: u16 = 500;
pub const MIN_PLAYERS: u8 = 2;
pub const MAX_PLAYERS: u8 = 6;
pub const MATCH_SEED: &[u8] = b"match";
pub const CONFIG_SEED: &[u8] = b"config";

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub authority: Pubkey,
    pub treasury: Pubkey,
    pub fee_bps: u16,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum MatchState {
    Open,
    Locked,
    Settled,
    Cancelled,
}

#[account]
#[derive(InitSpace)]
pub struct Match {
    pub match_id: [u8; 16],
    pub creator: Pubkey,
    pub stake: u64,
    pub max_players: u8,
    #[max_len(6)]
    pub players: Vec<Pubkey>,
    pub state: MatchState,
    pub settle_deadline: i64,
    pub result_hash: [u8; 32],
    pub bump: u8,
}
