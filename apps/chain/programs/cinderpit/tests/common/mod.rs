#![allow(dead_code)]
use anchor_lang::{system_program, AccountDeserialize, InstructionData, ToAccountMetas};
use cinderpit::state::{Config, Match, MatchState, CONFIG_SEED, MATCH_SEED};
use litesvm::{types::TransactionResult, LiteSVM};
use solana_sdk::{
    instruction::Instruction, pubkey::Pubkey, signature::Keypair, signer::Signer, transaction::Transaction,
};
use std::path::PathBuf;
use std::process::Command;

pub const SOL: u64 = 1_000_000_000;

/// Always runs `cargo build-sbf`, once per test binary. It is incremental, so it is cheap when
/// `src` is unchanged, and the `.so` can never be older than `src`. It needs no network once the
/// crates in `Cargo.lock` are cached.
pub fn program_so() -> PathBuf {
    static BUILT: std::sync::Once = std::sync::Once::new();
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    BUILT.call_once(|| {
        let status = Command::new("cargo")
            .args(["build-sbf", "--manifest-path"])
            .arg(dir.join("Cargo.toml"))
            .status()
            .expect("cargo build-sbf is required to run the in-process tests (see docs/SOLANA.md)");
        assert!(status.success(), "cargo build-sbf failed");
    });
    dir.join("../../target/deploy/cinderpit.so")
}

pub struct Env {
    pub svm: LiteSVM,
    pub payer: Keypair,
}

pub fn setup() -> Env {
    let mut svm = LiteSVM::new();
    svm.add_program_from_file(cinderpit::ID, program_so()).expect("load program");
    let payer = Keypair::new();
    svm.airdrop(&payer.pubkey(), 100 * SOL).unwrap();
    Env { svm, payer }
}

pub fn funded(env: &mut Env, sol: u64) -> Keypair {
    let k = Keypair::new();
    env.svm.airdrop(&k.pubkey(), sol * SOL).unwrap();
    k
}

pub fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[CONFIG_SEED], &cinderpit::ID).0
}

pub fn match_pda(id: &[u8; 16]) -> Pubkey {
    Pubkey::find_program_address(&[MATCH_SEED, id.as_ref()], &cinderpit::ID).0
}

pub fn send(env: &mut Env, ix: Instruction, signers: &[&Keypair]) -> TransactionResult {
    env.svm.expire_blockhash();
    let tx = Transaction::new_signed_with_payer(&[ix], Some(&signers[0].pubkey()), signers, env.svm.latest_blockhash());
    env.svm.send_transaction(tx)
}

pub fn init_config(env: &mut Env, fee_bps: u16) -> TransactionResult {
    let payer = env.payer.insecure_clone();
    let ix = Instruction {
        program_id: cinderpit::ID,
        accounts: cinderpit::accounts::InitializeConfig {
            config: config_pda(),
            payer: payer.pubkey(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: cinderpit::instruction::InitializeConfig {
            authority: payer.pubkey(),
            treasury: Pubkey::new_unique(),
            fee_bps,
        }
        .data(),
    };
    send(env, ix, &[&payer])
}

pub fn create_match(env: &mut Env, id: [u8; 16], stake: u64, max_players: u8) -> TransactionResult {
    let payer = env.payer.insecure_clone();
    let ix = Instruction {
        program_id: cinderpit::ID,
        accounts: cinderpit::accounts::CreateMatch {
            game: match_pda(&id),
            creator: payer.pubkey(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: cinderpit::instruction::CreateMatch { match_id: id, stake, max_players, settle_deadline: 1_000 }.data(),
    };
    send(env, ix, &[&payer])
}

pub fn join(env: &mut Env, id: [u8; 16], player: &Keypair) -> TransactionResult {
    let ix = Instruction {
        program_id: cinderpit::ID,
        accounts: cinderpit::accounts::JoinMatch {
            game: match_pda(&id),
            player: player.pubkey(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: cinderpit::instruction::JoinMatch {}.data(),
    };
    send(env, ix, &[player])
}

pub fn read_match(env: &Env, id: &[u8; 16]) -> Match {
    let acc = env.svm.get_account(&match_pda(id)).expect("match account");
    Match::try_deserialize(&mut acc.data.as_slice()).unwrap()
}

/// Overwrites the Match account's state by rewriting its data.
pub fn set_match_state(env: &mut Env, id: &[u8; 16], state: MatchState) {
    use anchor_lang::AccountSerialize;
    let pda = match_pda(id);
    let mut acc = env.svm.get_account(&pda).expect("match account");
    let mut m = Match::try_deserialize(&mut acc.data.as_slice()).unwrap();
    m.state = state;
    let mut data = Vec::new();
    m.try_serialize(&mut data).unwrap();
    acc.data[..data.len()].copy_from_slice(&data);
    env.svm.set_account(pda, acc).unwrap();
}

pub fn read_config(env: &Env) -> Config {
    let acc = env.svm.get_account(&config_pda()).expect("config account");
    Config::try_deserialize(&mut acc.data.as_slice()).unwrap()
}

/// True when the failed transaction logged the given error name.
pub fn failed_with(r: &TransactionResult, name: &str) -> bool {
    match r {
        Ok(_) => false,
        Err(e) => e.meta.logs.iter().any(|l| l.contains(name)),
    }
}
