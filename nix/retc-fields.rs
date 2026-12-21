//! Locate type 4 decode failures with the exact Alloy types used by the pinned client.
use alloy_consensus::TxEnvelope;
use alloy_eips::{eip2718::Decodable2718, eip2930::AccessList, eip7702::SignedAuthorization};
use alloy_primitives::{hex, Address, Bytes, U256};
use alloy_rlp::{Decodable, Header};
use serde_json::json;
use std::io::{self, BufRead};

fn inspect(bytes: &[u8]) -> (&'static str, String) {
    assert_eq!(bytes[0], 4);
    let mut buf = &bytes[1..];
    macro_rules! field {
        ($name:literal, $ty:ty) => {
            match <$ty>::decode(&mut buf) {
                Ok(value) => value,
                Err(err) => return ($name, format!("{err:?}")),
            }
        };
    }
    let outer = field!("envelope", Header);
    assert!(outer.list && outer.payload_length == buf.len());
    field!("chain_id", u64);
    field!("nonce", u64);
    field!("priority", u128);
    field!("fee", u128);
    field!("gas", u64);
    field!("destination", Address);
    field!("value", U256);
    field!("input", Bytes);
    field!("access", AccessList);
    let list = field!("authorizations", Vec<SignedAuthorization>);
    if list.is_empty() { ("empty", String::new()) } else { ("present", String::new()) }
}

fn main() {
    for (i,line) in io::stdin().lock().lines().enumerate() {
        let bytes = hex::decode(line.unwrap()).unwrap();
        let mut buf = bytes.as_slice();
        let outcome = match TxEnvelope::decode_2718(&mut buf) {
            Ok(_) => { assert!(buf.is_empty()); String::new() },
            Err(err) => format!("{err:?}"),
        };
        let (field,error) = inspect(&bytes);
        println!("{}",json!({"index":i,"envelope":outcome,"field":field,"error":error}));
    }
}
