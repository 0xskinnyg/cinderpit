mod common;
use anchor_lang::{system_program, AccountSerialize, InstructionData, ToAccountMetas};
use cinderpit::state::{Config, Match, MatchState};
use common::*;
use litesvm::types::TransactionResult;
use solana_sdk::{instruction::Instruction, pubkey::Pubkey, signature::Keypair, signer::Signer};

const ID: [u8; 16] = [3u8; 16];
const HASH: [u8; 32] = [5u8; 32];

/// A match with its own creator (not the authority, which pays the transaction fee).
struct Game {
    env: Env,
    creator: Pubkey,
    treasury: Pubkey,
    players: Vec<Keypair>,
}

fn create_by(env: &mut Env, creator: &Keypair, stake: u64) {
    let ix = Instruction {
        program_id: cinderpit::ID,
        accounts: cinderpit::accounts::CreateMatch {
            game: match_pda(&ID),
            creator: creator.pubkey(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: cinderpit::instruction::CreateMatch { match_id: ID, stake, max_players: 6, settle_deadline: 1_000 }.data(),
    };
    send(env, ix, &[creator]).unwrap();
}

/// A Locked match. The state is written directly; `lock.rs` covers the real `lock_match`.
fn locked(fee_bps: u16, stake: u64, count: usize) -> Game {
    let mut env = setup();
    init_config(&mut env, fee_bps).unwrap();
    let treasury = read_config(&env).treasury;
    env.svm.airdrop(&treasury, SOL).unwrap();
    let creator = funded(&mut env, 5);
    create_by(&mut env, &creator, stake);
    let players: Vec<Keypair> = (0..count).map(|_| funded(&mut env, 5)).collect();
    for p in &players {
        join(&mut env, ID, p).unwrap();
    }
    set_match_state(&mut env, &ID, MatchState::Locked);
    Game { env, creator: creator.pubkey(), treasury, players }
}

struct Args {
    authority: Keypair,
    winner: Pubkey,
    winner_account: Pubkey,
    treasury: Pubkey,
    creator: Pubkey,
}

fn args(g: &Game) -> Args {
    let winner = g.players[0].pubkey();
    Args {
        authority: g.env.payer.insecure_clone(),
        winner,
        winner_account: winner,
        treasury: g.treasury,
        creator: g.creator,
    }
}

fn settle(g: &mut Game, a: &Args) -> TransactionResult {
    let ix = Instruction {
        program_id: cinderpit::ID,
        accounts: cinderpit::accounts::Settle {
            config: config_pda(),
            authority: a.authority.pubkey(),
            game: match_pda(&ID),
            winner_account: a.winner_account,
            treasury: a.treasury,
            creator: a.creator,
        }
        .to_account_metas(None),
        data: cinderpit::instruction::Settle { winner: a.winner, result_hash: HASH }.data(),
    };
    send(&mut g.env, ix, &[&a.authority])
}

fn balance(g: &Game, k: &Pubkey) -> u64 {
    g.env.svm.get_balance(k).unwrap_or(0)
}

fn edit_match(g: &mut Game, f: impl FnOnce(&mut Match)) {
    let mut acc = g.env.svm.get_account(&match_pda(&ID)).unwrap();
    let mut m = read_match(&g.env, &ID);
    f(&mut m);
    let mut data = Vec::new();
    m.try_serialize(&mut data).unwrap();
    acc.data[..data.len()].copy_from_slice(&data);
    g.env.svm.set_account(match_pda(&ID), acc).unwrap();
}

/// Settles and checks the exact deltas of winner, treasury and creator, and that the match is closed.
fn assert_pays(g: &mut Game, payout: u64, fee: u64) -> Vec<String> {
    let a = args(g);
    let rent = balance(g, &match_pda(&ID)) - payout - fee;
    let before = (balance(g, &a.winner), balance(g, &g.treasury), balance(g, &g.creator));
    let meta = settle(g, &a).unwrap();
    assert_eq!(balance(g, &a.winner) - before.0, payout);
    assert_eq!(balance(g, &g.treasury) - before.1, fee);
    assert_eq!(balance(g, &g.creator) - before.2, rent);
    assert_eq!(balance(g, &match_pda(&ID)), 0);
    assert!(g.env.svm.get_account(&match_pda(&ID)).map_or(true, |acc| acc.data.is_empty()));
    meta.logs
}

/// The settle fails with `error` and no match, winner, treasury or creator lamports move.
fn assert_rejected(g: &mut Game, a: &Args, error: &str) {
    let keys = [match_pda(&ID), a.winner_account, g.treasury, g.creator];
    let before: Vec<u64> = keys.iter().map(|k| balance(g, k)).collect();
    let r = settle(g, a);
    assert!(failed_with(&r, error), "{error}: {r:?}");
    assert_eq!(keys.iter().map(|k| balance(g, k)).collect::<Vec<_>>(), before);
}

#[test]
fn settle_pays_winner_and_treasury_exactly_and_closes_the_match() {
    let mut g = locked(250, SOL, 2);
    let logs = assert_pays(&mut g, 1_950_000_000, 50_000_000);
    assert!(logs.iter().any(|l| l.starts_with("Program data: ")), "result event: {logs:?}");
}

#[test]
fn fee_rounds_down_like_the_client_math() {
    // pot 300_000_999, 2.5% = 7_500_024.975
    let mut g = locked(250, 100_000_333, 3);
    assert_pays(&mut g, 292_500_975, 7_500_024);
}

#[test]
fn zero_fee_pays_the_whole_pot() {
    let mut g = locked(0, SOL, 2);
    assert_pays(&mut g, 2 * SOL, 0);
}

#[test]
fn a_stored_fee_above_the_cap_is_clamped() {
    let mut g = locked(500, SOL, 2);
    let mut acc = g.env.svm.get_account(&config_pda()).unwrap();
    let mut c: Config = read_config(&g.env);
    c.fee_bps = 10_000;
    let mut data = Vec::new();
    c.try_serialize(&mut data).unwrap();
    acc.data[..data.len()].copy_from_slice(&data);
    g.env.svm.set_account(config_pda(), acc).unwrap();
    assert_pays(&mut g, 1_900_000_000, 100_000_000);
}

#[test]
fn only_the_config_authority_may_settle() {
    let mut g = locked(250, SOL, 2);
    let mut a = args(&g);
    a.authority = funded(&mut g.env, 1);
    assert_rejected(&mut g, &a, "WrongAuthority");
}

#[test]
fn treasury_and_creator_must_match() {
    let mut g = locked(250, SOL, 2);
    let mut a = args(&g);
    a.treasury = funded(&mut g.env, 1).pubkey();
    assert_rejected(&mut g, &a, "WrongTreasury");
    let mut a = args(&g);
    a.creator = funded(&mut g.env, 1).pubkey();
    assert_rejected(&mut g, &a, "WrongCreator");
}

#[test]
fn winner_must_be_a_member_and_match_the_account() {
    let mut g = locked(250, SOL, 2);
    let outsider = funded(&mut g.env, 1).pubkey();
    let mut a = args(&g);
    (a.winner, a.winner_account) = (outsider, outsider);
    assert_rejected(&mut g, &a, "WinnerNotPlayer");
    let mut a = args(&g);
    a.winner_account = g.players[1].pubkey();
    assert_rejected(&mut g, &a, "WinnerMismatch");
}

#[test]
fn settle_requires_a_locked_match() {
    for state in [MatchState::Open, MatchState::Settled, MatchState::Cancelled] {
        let mut g = locked(250, SOL, 2);
        set_match_state(&mut g.env, &ID, state);
        let a = args(&g);
        assert_rejected(&mut g, &a, "NotLocked");
    }
}

#[test]
fn a_second_settle_fails_and_pays_nothing() {
    let mut g = locked(250, SOL, 2);
    let a = args(&g);
    settle(&mut g, &a).unwrap();
    assert_rejected(&mut g, &a, "AccountNotInitialized");
}

#[test]
fn overflow_and_an_underfunded_match_are_rejected() {
    let mut g = locked(250, SOL, 2);
    edit_match(&mut g, |m| m.stake = u64::MAX);
    let a = args(&g);
    assert_rejected(&mut g, &a, "Overflow");
    // A stake the account never received.
    edit_match(&mut g, |m| m.stake = 100 * SOL);
    assert_rejected(&mut g, &a, "Overflow");
}

#[test]
fn a_creator_who_wins_gets_payout_and_rent() {
    let mut g = locked(250, SOL, 2);
    let winner = g.players[0].pubkey();
    edit_match(&mut g, |m| m.creator = winner);
    let rent = balance(&g, &match_pda(&ID)) - 2 * SOL;
    let before = balance(&g, &winner);
    let mut a = args(&g);
    a.creator = winner;
    settle(&mut g, &a).unwrap();
    assert_eq!(balance(&g, &winner) - before, 1_950_000_000 + rent);
}
