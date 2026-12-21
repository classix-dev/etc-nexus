//! Framed stdin adapter. Single-fixture assertions live in Retc's test crate.
use eces_tests::historical::{HistoricalTest, Issue, Rules};
use serde_json::{json, Value};
use std::io;

fn result(mut row: Value) -> Value {
    let network = row["Network"].as_str().unwrap().to_owned();
    let id = row["ID"].as_str().unwrap().to_owned();
    let mut rules = "unsupported";
    let outcome = HistoricalTest::parse(&network, row["Data"].take()).and_then(|test| {
        rules = match test.rules() {
            Rules::Classic => "classic",
            Rules::Ethereum => "ethereum",
        };
        test.run()
    });
    let (status, detail) = match outcome {
        Ok(()) => ("passed", String::new()),
        Err(Issue::Failed(reason)) => ("failed", reason),
        Err(Issue::Unsupported(reason)) => ("unsupported", reason),
        Err(Issue::Review(reason)) => ("review", reason),
    };
    json!([id, status, detail.chars().take(1024).collect::<String>(), rules])
}

fn main() {
    // Each worker takes the next line as soon as it finishes. Parsing and VM
    // execution happen outside the lock, with at most four providers in flight.
    let count = std::sync::Mutex::new(0usize);
    let mut results = std::thread::scope(|scope| {
        let workers: Vec<_> = (0..4).map(|_| scope.spawn(|| {
            let mut rows = Vec::new();
            loop {
                let mut line = String::new();
                let index = {
                    let mut n = count.lock().unwrap();
                    if io::stdin().read_line(&mut line).unwrap() == 0 {
                        break;
                    }
                    assert!(*n < 512);
                    *n += 1;
                    *n
                };
                rows.push((index, result(serde_json::from_str(&line).unwrap())));
            }
            rows
        })).collect();
        workers.into_iter().flat_map(|w| w.join().unwrap()).collect::<Vec<_>>()
    });
    assert!(!results.is_empty());
    results.sort_unstable_by_key(|(index, _)| *index);
    for (_, row) in results {
        println!("NEXUS {row}");
    }
    println!("PASS");
}
