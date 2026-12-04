mod common;
use anchor_lang::{solana_program::clock::Clock, InstructionData, ToAccountMetas};
use cinderpit::state::MatchState;
use common::*;
use litesvm::types::TransactionResult;
use solana_sdk::{instruction::Instruction, pubkey::Pubkey, signature::Keypair, signer::Signer};

const ID: [u8; 16] = [4u8; 16];
/// The deadline `common::create_match` uses.
const DEADLINE: i64 = 1_000;

/// An Open match with `count` players. The config authority is `env.payer`.
fn open(count: usize) -> (Env, Vec<Keypair>) {
    let mut env = setup();
    init_config(&mut env, 250).unwrap();
    create_match(&mut env, ID, SOL, 6).unwrap();
    let players: Vec<Keypair> = (0..count).map(|_| funded(&mut env, 5)).collect();
    for p in &players {
        join(&mut env, ID, p).unwrap();
    }
    (env, players)
}

fn lock_by(env: &mut Env, authority: &Keypair) -> TransactionResult {
    let ix = Instruction {
        program_id: cinderpit::ID,
        accounts: cinderpit::accounts::LockMatch {
            config: config_pda(),
            authority: authority.pubkey(),
            game: match_pda(&ID),
        }
        .to_account_metas(None),
        data: cinderpit::instruction::LockMatch {}.data(),
    };
    send(env, ix, &[authority])
}

fn lock(env: &mut Env) -> TransactionResult {
    let authority = env.payer.insecure_clone();
    lock_by(env, &authority)
}

fn set_time(env: &mut Env, unix_timestamp: i64) {
    let mut clock: Clock = env.svm.get_sysvar();
    clock.unix_timestamp = unix_timestamp;
    env.svm.set_sysvar(&clock);
}

fn balance(env: &Env, k: &Pubkey) -> u64 {
    env.svm.get_balance(k).unwrap_or(0)
}

/// The lock fails with `error` and the Match account is untouched.
fn assert_rejected(env: &mut Env, r: TransactionResult, before: Vec<u8>, error: &str) {
    assert!(failed_with(&r, error), "{error}: {r:?}");
    assert_eq!(env.svm.get_account(&match_pda(&ID)).unwrap().data, before);
}

fn data(env: &Env) -> Vec<u8> {
    env.svm.get_account(&match_pda(&ID)).unwrap().data
}

#[test]
fn lock_changes_only_the_state() {
    let (mut env, players) = open(2);
    let before = read_match(&env, &ID);
    let keys = [match_pda(&ID), players[0].pubkey(), players[1].pubkey()];
    let balances: Vec<u64> = keys.iter().map(|k| balance(&env, k)).collect();

    lock(&mut env).unwrap();

    let after = read_match(&env, &ID);
    assert_eq!(after.state, MatchState::Locked);
    assert_eq!(after.players, before.players);
    assert_eq!(after.stake, before.stake);
    assert_eq!(after.settle_deadline, before.settle_deadline);
    assert_eq!(keys.iter().map(|k| balance(&env, k)).collect::<Vec<_>>(), balances);
}

#[test]
fn only_the_authority_may_lock() {
    let (mut env, players) = open(2);
    let before = data(&env);
    let r = lock_by(&mut env, &players[0]);
    assert_rejected(&mut env, r, before, "WrongAuthority");
}

#[test]
fn only_an_open_match_can_be_locked() {
    for state in [MatchState::Locked, MatchState::Settled, MatchState::Cancelled] {
        let (mut env, _) = open(2);
        set_match_state(&mut env, &ID, state);
        let before = data(&env);
        let r = lock(&mut env);
        assert_rejected(&mut env, r, before, "NotOpen");
    }
}

#[test]
fn a_second_lock_is_rejected() {
    let (mut env, _) = open(2);
    lock(&mut env).unwrap();
    let before = data(&env);
    let r = lock(&mut env);
    assert_rejected(&mut env, r, before, "NotOpen");
}

#[test]
fn fewer_than_two_players_cannot_be_locked() {
    for count in [0, 1] {
        let (mut env, _) = open(count);
        let before = data(&env);
        let r = lock(&mut env);
        assert_rejected(&mut env, r, before, "NotEnoughPlayers");
    }
}

#[test]
fn lock_is_allowed_at_the_deadline_and_rejected_after_it() {
    let (mut env, _) = open(2);
    set_time(&mut env, DEADLINE + 1);
    let before = data(&env);
    let r = lock(&mut env);
    assert_rejected(&mut env, r, before, "DeadlinePassed");

    set_time(&mut env, DEADLINE);
    lock(&mut env).unwrap();
}

#[test]
fn nobody_can_join_after_the_lock() {
    let (mut env, _) = open(2);
    lock(&mut env).unwrap();
    let late = funded(&mut env, 5);
    let before = balance(&env, &match_pda(&ID));
    let r = join(&mut env, ID, &late);
    assert!(failed_with(&r, "NotOpen"), "{r:?}");
    assert_eq!(balance(&env, &match_pda(&ID)), before);
    assert_eq!(read_match(&env, &ID).players.len(), 2);
}

#[test]
fn create_join_lock_and_settle_with_real_instructions() {
    let (mut env, players) = open(2);
    lock(&mut env).unwrap();
    let authority = env.payer.insecure_clone();
    let winner = players[1].pubkey();
    let treasury = read_config(&env).treasury;
    env.svm.airdrop(&treasury, SOL).unwrap();
    let before = (balance(&env, &winner), balance(&env, &treasury));
    let ix = Instruction {
        program_id: cinderpit::ID,
        accounts: cinderpit::accounts::Settle {
            config: config_pda(),
            authority: authority.pubkey(),
            game: match_pda(&ID),
            winner_account: winner,
            treasury,
            creator: authority.pubkey(),
        }
        .to_account_metas(None),
        data: cinderpit::instruction::Settle { winner, result_hash: [9u8; 32] }.data(),
    };
    send(&mut env, ix, &[&authority]).unwrap();
    assert_eq!(balance(&env, &winner) - before.0, 1_950_000_000);
    assert_eq!(balance(&env, &treasury) - before.1, 50_000_000);
    assert_eq!(balance(&env, &match_pda(&ID)), 0);
}
