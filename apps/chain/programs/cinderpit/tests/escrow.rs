mod common;
use common::*;
use solana_sdk::signer::Signer;

const ID: [u8; 16] = [7u8; 16];

#[test]
fn config_accepts_fee_at_cap_and_rejects_above() {
    let mut env = setup();
    let r = init_config(&mut env, 501);
    assert!(failed_with(&r, "FeeTooHigh"), "{r:?}");
    assert!(env.svm.get_account(&config_pda()).is_none());
    init_config(&mut env, 500).unwrap();
    assert_eq!(read_config(&env).fee_bps, 500);
}

#[test]
fn create_match_rejects_zero_stake_and_bad_player_counts() {
    let mut env = setup();
    assert!(failed_with(&create_match(&mut env, ID, 0, 4), "ZeroStake"));
    assert!(failed_with(&create_match(&mut env, ID, SOL, 1), "InvalidPlayerCount"));
    assert!(failed_with(&create_match(&mut env, ID, SOL, 7), "InvalidPlayerCount"));
    create_match(&mut env, ID, SOL, 2).unwrap();
    create_match(&mut env, [8u8; 16], SOL, 6).unwrap();
    let m = read_match(&env, &ID);
    assert_eq!((m.stake, m.max_players, m.players.len()), (SOL, 2, 0));
}

#[test]
fn join_takes_exact_stake_and_conserves_lamports() {
    let mut env = setup();
    create_match(&mut env, ID, SOL, 3).unwrap();
    let (a, b) = (funded(&mut env, 5), funded(&mut env, 5));
    let pda = match_pda(&ID);
    let rent = env.svm.get_balance(&pda).unwrap();
    let before = env.svm.get_balance(&a.pubkey()).unwrap() + env.svm.get_balance(&b.pubkey()).unwrap() + rent;
    join(&mut env, ID, &a).unwrap();
    join(&mut env, ID, &b).unwrap();
    assert_eq!(env.svm.get_balance(&pda).unwrap(), rent + 2 * SOL);
    let after = env.svm.get_balance(&a.pubkey()).unwrap() + env.svm.get_balance(&b.pubkey()).unwrap() + env.svm.get_balance(&pda).unwrap();
    // Only the two 5000-lamport signature fees leave the three accounts.
    assert_eq!(before - after, 2 * 5_000, "joins move lamports, never create or burn them");
    assert_eq!(read_match(&env, &ID).players, vec![a.pubkey(), b.pubkey()]);
}

#[test]
fn double_join_is_rejected_and_costs_nothing() {
    let mut env = setup();
    create_match(&mut env, ID, SOL, 3).unwrap();
    let a = funded(&mut env, 5);
    join(&mut env, ID, &a).unwrap();
    let pot = env.svm.get_balance(&match_pda(&ID)).unwrap();
    assert!(failed_with(&join(&mut env, ID, &a), "AlreadyJoined"));
    assert_eq!(env.svm.get_balance(&match_pda(&ID)).unwrap(), pot);
    assert_eq!(read_match(&env, &ID).players.len(), 1);
}

#[test]
fn join_fails_when_player_cannot_pay_exact_stake() {
    let mut env = setup();
    create_match(&mut env, ID, 10 * SOL, 2).unwrap();
    let poor = funded(&mut env, 1);
    assert!(join(&mut env, ID, &poor).is_err());
    assert!(read_match(&env, &ID).players.is_empty());
}

#[test]
fn join_rejects_a_full_match() {
    let mut env = setup();
    create_match(&mut env, ID, SOL, 2).unwrap();
    for _ in 0..2 {
        let p = funded(&mut env, 3);
        join(&mut env, ID, &p).unwrap();
    }
    let late = funded(&mut env, 3);
    assert!(failed_with(&join(&mut env, ID, &late), "MatchFull"));
}

#[test]
fn join_rejects_every_non_open_state_and_changes_nothing() {
    use cinderpit::state::MatchState;
    for state in [MatchState::Locked, MatchState::Settled, MatchState::Cancelled] {
        let mut env = setup();
        create_match(&mut env, ID, SOL, 3).unwrap();
        let first = funded(&mut env, 5);
        join(&mut env, ID, &first).unwrap();
        set_match_state(&mut env, &ID, state);
        let pot = env.svm.get_balance(&match_pda(&ID)).unwrap();
        let late = funded(&mut env, 5);
        let late_before = env.svm.get_balance(&late.pubkey()).unwrap();
        assert!(failed_with(&join(&mut env, ID, &late), "NotOpen"), "state {state:?}");
        assert_eq!(env.svm.get_balance(&match_pda(&ID)).unwrap(), pot);
        assert_eq!(env.svm.get_balance(&late.pubkey()).unwrap(), late_before - 5_000);
        let m = read_match(&env, &ID);
        assert_eq!(m.players, vec![first.pubkey()]);
        assert_eq!(m.state, state);
    }
}
