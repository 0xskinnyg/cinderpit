mod common;
use anchor_lang::{solana_program::clock::Clock, system_program, InstructionData, ToAccountMetas};
use cinderpit::state::MatchState;
use common::*;
use litesvm::types::TransactionResult;
use solana_sdk::{
    instruction::{AccountMeta, Instruction},
    pubkey::Pubkey,
    signature::Keypair,
    signer::Signer,
};

const ID: [u8; 16] = [6u8; 16];
const DEADLINE: i64 = 1_000;
const STAKE: u64 = SOL;

/// A match past its deadline, with its own creator. `env.payer` only pays the refund fee.
struct Game {
    env: Env,
    creator: Pubkey,
    players: Vec<Pubkey>,
}

fn open(count: usize) -> Game {
    let mut env = setup();
    let creator = funded(&mut env, 5);
    let ix = Instruction {
        program_id: cinderpit::ID,
        accounts: cinderpit::accounts::CreateMatch {
            game: match_pda(&ID),
            creator: creator.pubkey(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: cinderpit::instruction::CreateMatch { match_id: ID, stake: STAKE, max_players: 6, settle_deadline: DEADLINE }.data(),
    };
    send(&mut env, ix, &[&creator]).unwrap();
    let players: Vec<Keypair> = (0..count).map(|_| funded(&mut env, 5)).collect();
    for p in &players {
        join(&mut env, ID, p).unwrap();
    }
    set_time(&mut env, DEADLINE + 1);
    Game { env, creator: creator.pubkey(), players: players.iter().map(|p| p.pubkey()).collect() }
}

fn set_time(env: &mut Env, unix_timestamp: i64) {
    let mut clock: Clock = env.svm.get_sysvar();
    clock.unix_timestamp = unix_timestamp;
    env.svm.set_sysvar(&clock);
}

/// Sends `refund` with the given creator and player accounts, signed only by the fee payer.
fn refund_with(g: &mut Game, creator: Pubkey, players: &[Pubkey]) -> TransactionResult {
    let mut accounts = cinderpit::accounts::Refund { game: match_pda(&ID), creator }.to_account_metas(None);
    accounts.extend(players.iter().map(|p| AccountMeta::new(*p, false)));
    let ix = Instruction { program_id: cinderpit::ID, accounts, data: cinderpit::instruction::Refund {}.data() };
    let payer = g.env.payer.insecure_clone();
    send(&mut g.env, ix, &[&payer])
}

fn refund(g: &mut Game) -> TransactionResult {
    let (creator, players) = (g.creator, g.players.clone());
    refund_with(g, creator, &players)
}

fn balance(g: &Game, k: &Pubkey) -> u64 {
    g.env.svm.get_balance(k).unwrap_or(0)
}

/// Balances of the match, the creator and every player.
fn balances(g: &Game) -> Vec<u64> {
    [match_pda(&ID), g.creator].iter().chain(&g.players).map(|k| balance(g, k)).collect()
}

/// Refunds and checks every player got exactly the stake, the creator the rest, and the account closed.
fn assert_refunds(g: &mut Game) {
    let before = balances(g);
    let rent = before[0] - STAKE * g.players.len() as u64;
    refund(g).unwrap();
    let mut expected = vec![0, before[1] + rent];
    expected.extend(before[2..].iter().map(|b| b + STAKE));
    assert_eq!(balances(g), expected);
    assert!(g.env.svm.get_account(&match_pda(&ID)).map_or(true, |a| a.data.is_empty()));
}

/// The refund fails with `error`; no lamports move and the Match account is untouched.
fn assert_rejected(g: &mut Game, creator: Pubkey, players: &[Pubkey], error: &str) {
    let before = (balances(g), g.env.svm.get_account(&match_pda(&ID)).unwrap().data);
    let r = refund_with(g, creator, players);
    assert!(failed_with(&r, error), "{error}: {r:?}");
    assert_eq!((balances(g), g.env.svm.get_account(&match_pda(&ID)).unwrap().data), before);
}

#[test]
fn an_open_match_is_refunded() {
    assert_refunds(&mut open(3));
}

#[test]
fn a_locked_match_is_refunded() {
    let mut g = open(6);
    set_match_state(&mut g.env, &ID, MatchState::Locked);
    assert_refunds(&mut g);
}

#[test]
fn a_match_with_no_players_returns_the_rent() {
    assert_refunds(&mut open(0));
}

#[test]
fn refund_is_rejected_up_to_and_at_the_deadline() {
    let mut g = open(2);
    for now in [DEADLINE - 1, DEADLINE] {
        set_time(&mut g.env, now);
        let (creator, players) = (g.creator, g.players.clone());
        assert_rejected(&mut g, creator, &players, "DeadlineNotPassed");
    }
}

#[test]
fn a_settled_or_cancelled_match_is_not_refunded() {
    for state in [MatchState::Settled, MatchState::Cancelled] {
        let mut g = open(2);
        set_match_state(&mut g.env, &ID, state);
        let (creator, players) = (g.creator, g.players.clone());
        assert_rejected(&mut g, creator, &players, "NotRefundable");
    }
}

#[test]
fn the_player_accounts_must_be_exactly_the_players_in_order() {
    let mut g = open(3);
    let [a, b, c] = [g.players[0], g.players[1], g.players[2]];
    let stranger = funded(&mut g.env, 5).pubkey();
    let creator = g.creator;
    let cases: [&[Pubkey]; 7] = [
        &[a, b, stranger],    // wrong
        &[a, b],              // missing
        &[],                  // all missing
        &[a, b, c, stranger], // extra
        &[a, b, c, c],        // extra repeat
        &[a, a, c],           // repeated in place of another
        &[b, a, c],           // reordered
    ];
    for players in cases {
        assert_rejected(&mut g, creator, players, "WrongPlayerAccounts");
    }
}

#[test]
fn the_rent_only_goes_to_the_stored_creator() {
    let mut g = open(2);
    let stranger = funded(&mut g.env, 5).pubkey();
    let players = g.players.clone();
    assert_rejected(&mut g, stranger, &players, "WrongCreator");
}

#[test]
fn a_second_refund_is_rejected() {
    let mut g = open(2);
    refund(&mut g).unwrap();
    let before = balances(&g);
    let r = refund(&mut g);
    assert!(failed_with(&r, "AccountNotInitialized"), "{r:?}");
    assert_eq!(balances(&g), before);
}
