//! Produces `packages/chain/test/fixtures/chain.json`, the byte-exact reference for the TypeScript
//! instruction builders and account decoders. By default the test only checks that the committed
//! file is current. Regenerate with `CINDERPIT_WRITE_FIXTURES=1 cargo test --test fixtures`.
mod common;
use anchor_lang::{system_program, AccountSerialize, Discriminator, InstructionData, Space, ToAccountMetas};
use cinderpit::state::{Config, Match, MatchState};
use solana_sdk::{instruction::AccountMeta, pubkey::Pubkey};
use std::path::PathBuf;

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn key(n: u8) -> Pubkey {
    Pubkey::new_from_array([n; 32])
}

fn metas(m: &[AccountMeta]) -> String {
    let items: Vec<String> = m
        .iter()
        .map(|a| format!("{{ \"pubkey\": \"{}\", \"isSigner\": {}, \"isWritable\": {} }}", a.pubkey, a.is_signer, a.is_writable))
        .collect();
    format!("[{}]", items.join(", "))
}

/// Account data as stored on chain: the serialized struct zero-padded to the allocated size.
fn padded<T: AccountSerialize>(v: &T, space: usize) -> Vec<u8> {
    let mut d = Vec::new();
    v.try_serialize(&mut d).unwrap();
    assert!(d.len() <= space);
    d.resize(space, 0);
    d
}

fn match_json(name: &str, m: &Match) -> String {
    let data = padded(m, 8 + Match::INIT_SPACE);
    let players: Vec<String> = m.players.iter().map(|p| format!("\"{p}\"")).collect();
    format!(
        "    \"{name}\": {{ \"data\": \"{}\", \"matchId\": \"{}\", \"creator\": \"{}\", \"stake\": \"{}\", \"maxPlayers\": {}, \"players\": [{}], \"state\": {}, \"settleDeadline\": \"{}\", \"resultHash\": \"{}\", \"bump\": {} }}",
        hex(&data), hex(&m.match_id), m.creator, m.stake, m.max_players, players.join(", "),
        m.state as u8, m.settle_deadline, hex(&m.result_hash), m.bump
    )
}

#[test]
fn chain_fixtures_are_current() {
    let (authority, treasury, payer, creator, p1, p2) = (key(1), key(2), key(3), key(4), key(5), key(6));
    let id = [9u8; 16];
    let config = common::config_pda();
    let game = common::match_pda(&id);

    let init_accounts = cinderpit::accounts::InitializeConfig { config, payer, system_program: system_program::ID }.to_account_metas(None);
    let init_data = cinderpit::instruction::InitializeConfig { authority, treasury, fee_bps: 250 }.data();
    let create_accounts = cinderpit::accounts::CreateMatch { game, creator, system_program: system_program::ID }.to_account_metas(None);
    let create_data = cinderpit::instruction::CreateMatch { match_id: id, stake: 1_500_000_000, max_players: 4, settle_deadline: -1_234_567 }.data();
    let join_accounts = cinderpit::accounts::JoinMatch { game, player: p1, system_program: system_program::ID }.to_account_metas(None);
    let join_data = cinderpit::instruction::JoinMatch {}.data();

    let cfg = Config { authority, treasury, fee_bps: 250, bump: 254 };
    let cfg_data = padded(&cfg, 8 + Config::INIT_SPACE);

    let mut m = Match {
        match_id: id,
        creator,
        stake: 1_500_000_000,
        max_players: 4,
        players: vec![],
        state: MatchState::Open,
        settle_deadline: -1_234_567,
        result_hash: [0u8; 32],
        bump: 253,
    };
    let open = match_json("matchOpen", &m);
    m.players = vec![p1, p2];
    let joined = match_json("matchJoined", &m);
    m.state = MatchState::Settled;
    m.result_hash = [0xab; 32];
    let settled = match_json("matchSettled", &m);

    let json = format!(
        "{{\n  \"programId\": \"{}\",\n  \"configPda\": \"{config}\",\n  \"matchPda\": \"{game}\",\n  \"discriminators\": {{ \"config\": \"{}\", \"match\": \"{}\" }},\n  \"sizes\": {{ \"config\": {}, \"match\": {} }},\n  \"instructions\": {{\n    \"initializeConfig\": {{ \"authority\": \"{authority}\", \"treasury\": \"{treasury}\", \"feeBps\": 250, \"payer\": \"{payer}\", \"data\": \"{}\", \"keys\": {} }},\n    \"createMatch\": {{ \"matchId\": \"{}\", \"stake\": \"1500000000\", \"maxPlayers\": 4, \"settleDeadline\": \"-1234567\", \"creator\": \"{creator}\", \"data\": \"{}\", \"keys\": {} }},\n    \"joinMatch\": {{ \"matchId\": \"{}\", \"player\": \"{p1}\", \"data\": \"{}\", \"keys\": {} }}\n  }},\n  \"accounts\": {{\n    \"config\": {{ \"data\": \"{}\", \"authority\": \"{authority}\", \"treasury\": \"{treasury}\", \"feeBps\": 250, \"bump\": 254 }},\n{open},\n{joined},\n{settled}\n  }}\n}}\n",
        cinderpit::ID, hex(&Config::DISCRIMINATOR), hex(&Match::DISCRIMINATOR),
        8 + Config::INIT_SPACE, 8 + Match::INIT_SPACE,
        hex(&init_data), metas(&init_accounts),
        hex(&id), hex(&create_data), metas(&create_accounts),
        hex(&id), hex(&join_data), metas(&join_accounts),
        hex(&cfg_data),
    );

    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../../packages/chain/test/fixtures/chain.json");
    if std::env::var("CINDERPIT_WRITE_FIXTURES").is_ok() {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, &json).unwrap();
    }
    let committed = std::fs::read_to_string(&path).expect("fixtures missing: run with CINDERPIT_WRITE_FIXTURES=1");
    assert_eq!(committed, json, "fixtures are stale: run with CINDERPIT_WRITE_FIXTURES=1");
}
