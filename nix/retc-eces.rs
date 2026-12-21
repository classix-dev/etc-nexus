//! Offline ECES entry point for the pinned RetC fixture library.
use eces_tests::{blockchain::BlockchainTests, state::StateTests, transaction::TransactionTests, Format};
use serde_json::json;
use std::{fs, io::{self, BufRead}, path::{Component, Path}};

fn run<F: Format>(path: &str, network: &str, bytes: &[u8]) -> Result<(), String> {
    let file = serde_json::from_slice::<F::File>(bytes).map_err(|e| e.to_string())?;
    let entries = F::run(&file, network);
    if entries.is_empty() {
        return Err("empty fixture".into());
    }
    for (name, result) in entries {
        let (state, detail) = match result {
            Ok(known) if known.is_empty() => ("passed", String::new()),
            Ok(known) => ("divergence", format!("{known:?}")),
            Err(err) => ("failed", err),
        };
        println!("{}", json!({"path":path,"selector":name,"state":state,"detail":detail}));
    }
    Ok(())
}

fn main() {
    let mut files = 0;
    for line in io::stdin().lock().lines() {
        let path = line.expect("fixture path");
        assert!(Path::new(&path).components().all(|c| matches!(c,Component::Normal(_))));
        let mut parts = path.split('/');
        let format = parts.next().unwrap();
        let network = parts.next().unwrap().strip_prefix("for_").unwrap();
        assert!(matches!(network, "spiral" | "spiraltowaspat5" | "wasp"));
        let bytes = fs::read(Path::new("/fixtures").join(&path)).expect("read fixture");
        let result = match format {
            "blockchain_tests" => run::<BlockchainTests>(&path, network, &bytes),
            "state_tests" => run::<StateTests>(&path, network, &bytes),
            "transaction_tests" => run::<TransactionTests>(&path, network, &bytes),
            _ => panic!("unsupported format"),
        };
        if let Err(reason) = result {
            println!("{}",json!({"path":path,"state":"review","detail":reason}));
        }
        files += 1;
    }
    assert!(files > 0);
    println!("{}",json!({"files":files}));
}
