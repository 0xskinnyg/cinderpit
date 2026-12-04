use anchor_lang::prelude::*;

#[error_code]
pub enum CinderpitError {
    #[msg("fee_bps exceeds the 500 basis point cap")]
    FeeTooHigh,
    #[msg("stake must be greater than zero")]
    ZeroStake,
    #[msg("max_players must be between 2 and 6")]
    InvalidPlayerCount,
    #[msg("match is not open")]
    NotOpen,
    #[msg("match is full")]
    MatchFull,
    #[msg("player already joined")]
    AlreadyJoined,
    #[msg("arithmetic overflow")]
    Overflow,
    #[msg("signer is not the settle authority")]
    WrongAuthority,
    #[msg("treasury does not match the config")]
    WrongTreasury,
    #[msg("creator does not match the match")]
    WrongCreator,
    #[msg("match is not locked")]
    NotLocked,
    #[msg("winner is not a player in the match")]
    WinnerNotPlayer,
    #[msg("winner account does not match the winner argument")]
    WinnerMismatch,
    #[msg("not enough players to lock the match")]
    NotEnoughPlayers,
    #[msg("settle deadline has passed")]
    DeadlinePassed,
    #[msg("match is not open or locked")]
    NotRefundable,
    #[msg("settle deadline has not passed")]
    DeadlineNotPassed,
    #[msg("player accounts do not match the match players")]
    WrongPlayerAccounts,
    #[msg("signer has not joined the match")]
    NotJoined,
}
