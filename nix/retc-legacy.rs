//! Original Frontier and Homestead blocks, before EIP-155 chain IDs.
use eces_tests::{blockchain::BlockchainTests, Format};
use serde_json::{json, Value};
use std::io::{self, BufRead};

fn main() {
    let mut n = 0;
    for line in io::stdin().lock().lines() {
        let mut row: Value = serde_json::from_str(&line.unwrap()).unwrap();
        let id = row["ID"].as_str().unwrap().to_owned();
        let network = row["Network"].as_str().unwrap().to_owned();
        assert!(matches!(network.as_str(), "Frontier" | "Homestead" | "FrontierToHomesteadAt5"));
        let case = &mut row["Data"];
        assert!(case["network"] == network && case["sealEngine"] == "NoProof");
        // This historical format has no per-transaction receipt vectors.
        // Never use the compatibility path for a supplied vector, even [].
        assert!(case["blocks"].as_array().unwrap().iter().all(|b| b.get("receipts").is_none()));
        assert!(case.get("config").is_none());
        case["config"] = json!({"chainid": "0x3d", "network":network});
        let file = json!({(id.clone()):case});
        let bytes = serde_json::to_vec(&file).unwrap();
        let (status, detail) = match serde_json::from_slice::<<BlockchainTests as Format>::File>(&bytes) {
            Err(e) => ("review", e.to_string()),
            Ok(input) => {
                let mut results = BlockchainTests::run(&input, &network.to_lowercase());
                assert_eq!(results.len(), 1);
                let (key,result) = results.pop().unwrap();
                assert_eq!(id, key);
                match result {
                    Ok(v) if v.is_empty() => ("passed",String::new()),
                    Ok(v) => ("review",format!("{v:?}")),
                    Err(e) => ("review",e),
                }
            }
        };
        println!("NEXUS {}", json!([id,status,detail.chars().take(1024).collect::<String>()]));
        n+=1;
    }
    assert!((1..=512).contains(&n));
    println!("PASS");
}
