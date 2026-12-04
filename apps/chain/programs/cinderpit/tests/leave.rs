mod common;
use anchor_lang::{InstructionData, ToAccountMetas};
use cinderpit::state::MatchState;
use common::*;
use litesvm::types::TransactionResult;
use solana_sdk::{instruction::Instruction, pubkey::Pubkey, signature::Keypair, signer::Signer};

const ID: [u8; 16] = [7u8; 16];
const STAKE: u64 = SOL;

/// An open match created by `env.payer`, with `count` joined players.
fn open(count: usize) -> (Env, Vec<Keypair>) {
    let mut env = setup();
    create_match(&mut env, ID, STAKE, 6).unwrap();
    let players: Vec<Keypair> = (0..count).map(|_| funded(&mut env, 5)).collect();
    for p in &players {
        join(&mut env, ID, p).unwrap();
    }
    (env, players)
}

fn leave_ix(game: Pubkey, player: Pubkey) -> Instruction {
    Instruction {
        program_id: cinderpit::ID,
        accounts: cinderpit::accounts::LeaveMatch { game, player }.to_account_metas(None),
        data: cinderpit::instruction::LeaveMatch {}.data(),
    }
}

/// `env.payer` pays the transaction fee, so player balances change only by what the program moves.
fn leave(env: &mut Env, player: &Keypair) -> TransactionResult {
    let payer = env.payer.insecure_clone();
    send(env, leave_ix(match_pda(&ID), player.pubkey()), &[&payer, player])
}

fn balance(env: &Env, k: &Pubkey) -> u64 {
    env.svm.get_balance(k).unwrap_or(0)
}

/// Balances of the match and every player, and the Match account data.
fn snapshot(env: &Env, players: &[Keypair]) -> (Vec<u64>, Vec<u8>) {
    let mut balances = vec![balance(env, &match_pda(&ID))];
    balances.extend(players.iter().map(|p| balance(env, &p.pubkey())));
    (balances, env.svm.get_account(&match_pda(&ID)).unwrap().data)
}

#[test]
fn a_player_leaves_with_exactly_the_stake() {
    let (mut env, players) = open(3);
    let before = snapshot(&env, &players).0;
    leave(&mut env, &players[1]).unwrap();
    let expected = vec![before[0] - STAKE, before[1], before[2] + STAKE, before[3]];
    assert_eq!(snapshot(&env, &players).0, expected);
    let m = read_match(&env, &ID);
    assert_eq!(m.players, vec![players[0].pubkey(), players[2].pubkey()]);
    assert_eq!(m.state, MatchState::Open);
}

#[test]
fn the_match_stays_open_with_its_rent_when_everyone_leaves() {
    let mut env = setup();
    create_match(&mut env, ID, STAKE, 2).unwrap();
    let rent = balance(&env, &match_pda(&ID));
    let creator = env.payer.insecure_clone();
    join(&mut env, ID, &creator).unwrap();
    let other = funded(&mut env, 5);
    join(&mut env, ID, &other).unwrap();

    send(&mut env, leave_ix(match_pda(&ID), creator.pubkey()), &[&creator]).unwrap();
    leave(&mut env, &other).unwrap();

    assert_eq!(balance(&env, &match_pda(&ID)), rent);
    let m = read_match(&env, &ID);
    assert!(m.players.is_empty());
    assert_eq!(m.state, MatchState::Open);
}

#[test]
fn a_player_who_left_can_join_again() {
    let (mut env, players) = open(2);
    leave(&mut env, &players[0]).unwrap();
    let before = balance(&env, &match_pda(&ID));
    join(&mut env, ID, &players[0]).unwrap();
    assert_eq!(balance(&env, &match_pda(&ID)), before + STAKE);
    assert_eq!(read_match(&env, &ID).players, vec![players[1].pubkey(), players[0].pubkey()]);
}

#[test]
fn a_non_member_cannot_leave() {
    let (mut env, players) = open(2);
    let stranger = funded(&mut env, 5);
    let before = (snapshot(&env, &players), balance(&env, &stranger.pubkey()));
    let r = leave(&mut env, &stranger);
    assert!(failed_with(&r, "NotJoined"), "{r:?}");
    assert_eq!((snapshot(&env, &players), balance(&env, &stranger.pubkey())), before);
}

#[test]
fn a_second_leave_is_rejected() {
    let (mut env, players) = open(2);
    leave(&mut env, &players[0]).unwrap();
    let before = snapshot(&env, &players);
    let r = leave(&mut env, &players[0]);
    assert!(failed_with(&r, "NotJoined"), "{r:?}");
    assert_eq!(snapshot(&env, &players), before);
}

#[test]
fn leave_needs_the_players_signature() {
    let (mut env, players) = open(2);
    let before = snapshot(&env, &players);
    let mut ix = leave_ix(match_pda(&ID), players[0].pubkey());
    ix.accounts[1].is_signer = false;
    let payer = env.payer.insecure_clone();
    let r = send(&mut env, ix, &[&payer]);
    assert!(failed_with(&r, "AccountNotSigner"), "{r:?}");
    assert_eq!(snapshot(&env, &players), before);
}

#[test]
fn leave_is_rejected_unless_the_match_is_open() {
    for state in [MatchState::Locked, MatchState::Settled, MatchState::Cancelled] {
        let (mut env, players) = open(2);
        set_match_state(&mut env, &ID, state);
        let before = snapshot(&env, &players);
        let r = leave(&mut env, &players[0]);
        assert!(failed_with(&r, "NotOpen"), "{state:?}: {r:?}");
        assert_eq!(snapshot(&env, &players), before);
    }
}

#[test]
fn the_game_account_must_be_the_programs_match_pda() {
    let (mut env, players) = open(2);
    let real = env.svm.get_account(&match_pda(&ID)).unwrap();
    let mut foreign = real.clone();
    foreign.owner = Pubkey::new_unique();
    // A copy of the match at the wrong address, and one owned by another program.
    for (account, error) in [(real, "ConstraintSeeds"), (foreign, "AccountOwnedByWrongProgram")] {
        let fake = Pubkey::new_unique();
        env.svm.set_account(fake, account.clone()).unwrap();
        let before = snapshot(&env, &players);
        let payer = env.payer.insecure_clone();
        let r = send(&mut env, leave_ix(fake, players[0].pubkey()), &[&payer, &players[0]]);
        assert!(failed_with(&r, error), "{error}: {r:?}");
        assert_eq!(snapshot(&env, &players), before);
        assert_eq!(balance(&env, &fake), account.lamports);
    }
}
