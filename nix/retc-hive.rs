// Included in eces_tests::shim::run_case. Input contains only Hive's genesis,
// activation schedule and raw RLP blocks. The simulator checks both hashes.
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HiveInput {
    network: crate::Network,
    genesis: alloy_genesis::Genesis,
    blocks: Vec<alloy_primitives::Bytes>,
}

pub fn hive_import(input: HiveInput) -> Result<(B256, B256), String> {
    let chain_spec = input.network.chain_spec();
    let factory = create_test_provider_factory(Arc::new(chain_spec.inner.clone()));
    let provider = factory.database_provider_rw().map_err(|err| at(0, err))?;
    let header = reth_chainspec::make_genesis_header(&input.genesis, &chain_spec.inner.hardforks);
    let genesis = SealedBlock::<Block>::from_sealed_parts(
        SealedHeader::seal_slow(header), Default::default()
    ).try_recover_unchecked().expect("empty genesis");
    let first = genesis.hash();
    let state = &input.genesis.alloc;
    provider.insert_block(&genesis).map_err(|e| at(0, e))?;
    provider.static_file_provider().commit().map_err(|e| at(0, e))?;
    provider.static_file_provider().latest_writer(StaticFileSegment::Receipts)
        .and_then(|mut w| w.increment_block(0)).map_err(|e| at(0, e))?;
    insert_genesis_state(&provider, state.iter()).map_err(|e| at(0, e))?;
    insert_genesis_hashes(&provider, state.iter()).map_err(|e| at(0, e))?;
    insert_genesis_history(&provider, state.iter()).map_err(|e| at(0, e))?;
    let (root, updates) = reth_trie_db::with_adapter!(&provider, |A| {
        StateRoot::<reth_trie_db::DatabaseTrieCursorFactory<_, A>, _>::from_tx(provider.tx_ref())
            .root_with_updates()
    }).map_err(|e| at(0, e))?;
    if root != genesis.state_root {
        return Err("genesis allocation mismatch".into());
    }
    provider.write_trie_updates(updates).map_err(|e| at(0, e))?;
    let consensus = no_proof_consensus(chain_spec.clone(), &genesis);
    let evm = EtcEvmConfig::new(chain_spec.clone());
    let mut parent = genesis;
    for (i, bytes) in input.blocks.iter().enumerate() {
        let imported = decode_block(bytes, &chain_spec, parent.number + 1).and_then(|block| {
            let result = execute(&provider, &consensus, &evm, &parent, &block)?;
            Ok((block, result))
        });
        match imported {
            Ok((block, result)) if result.root == block.state_root => {
                commit(&provider, &block, result).map_err(|e| at(i + 1, e))?;
                parent = block;
            }
            Err(Rejection::Other(error)) => return Err(at(i + 1, error)),
            _ => continue,
        }
    }
    Ok((first, parent.hash()))
}
