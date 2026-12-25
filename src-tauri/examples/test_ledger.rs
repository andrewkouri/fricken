// Pipe test operations to the same in-memory ledger as the desktop sample.
// This executable is only built for the frontend tests. It exposes no network port.
#[allow(dead_code)]
#[path = "../src/ledger.rs"]
mod ledger;
use ledger::Ledger;
use serde_json::{json, Value};
use std::io::{self, BufRead};
fn run(book: &mut Ledger, line: &str) -> ledger::Result<Value> {
    let cmd: Value = serde_json::from_str(line)?;
    if cmd["action"] == "current" {
        return Ok(Value::Null);
    }
    if cmd["action"] == "sample" {
        return book.read();
    }
    book.apply(
        cmd["id"].as_str().unwrap(),
        cmd["revision"].as_i64().unwrap(),
        serde_json::from_value(cmd["changes"].clone())?,
    )
}
fn main() {
    let mut book = Ledger::open(None, true).unwrap();
    for result in io::stdin().lock().lines() {
        let line = result.unwrap();
        let v = run(&mut book, &line).unwrap_or_else(|e| json!({"error":e.to_string()}));
        println!("{}", v);
    }
}
