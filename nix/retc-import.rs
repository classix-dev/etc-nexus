// One ordered response per Hive request. No expected outcomes are supplied.
use eces_tests::shim::run_case::{hive_import, HiveInput};
use std::io::{self, BufRead, Write};
fn main() {
    for line in io::stdin().lock().lines() {
        let input: HiveInput = serde_json::from_str(&line.expect("request")).expect("Hive input");
        let heads = std::thread::Builder::new().stack_size(32 << 20)
            .spawn(move || hive_import(input)).unwrap().join().unwrap().expect("import");
        println!("{}", serde_json::to_string(&heads).unwrap());
        io::stdout().flush().unwrap();
    }
}
