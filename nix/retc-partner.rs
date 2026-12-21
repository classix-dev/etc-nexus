// One node on the selected NoProof chain. Only the external fixture peer can dial it.
#[tokio::test(flavor = "multi_thread")]
async fn nexus_partner() -> eyre::Result<()> {
    use std::fs;
    use alloy_primitives::hex;
    let raw = fs::read("/tmp/retc.json")?;
    let input: serde_json::Value = serde_json::from_slice(&raw)?;
    let seed = std::env::var("ROLE")? == "seed";
    let (role, other) = if seed { ("seed","sink") } else { ("sink","seed") };
    let blocks = input["blocks"].as_array().unwrap();
    assert!(matches!(blocks.len(), 6 | 257));
    let genesis: Genesis = serde_json::from_value(input["genesis"].clone())?;
    assert_eq!(genesis.config.chain_id, 61);
    let forks = EtcForkBlocks {
        homestead: Some(0), gas_reprice: Some(0), die_hard: Some(0),
        gotham: Some(0), defuse: Some(0), atlantis: Some(0), agharta: Some(0),
        phoenix: Some(0), thanos: Some(0), magneto: Some(0), mystique: Some(0),
        spiral: Some(0), wasp: Some(if blocks.len()==6 { 5 } else { 0 }),
    };
    let params = EtcParams { network_id: 61921712, ecip1017_era_rounds: 5_000_000, ..Default::default() };
    let spec = Arc::new(EtcChainSpec::new(Chain::from_id(61), genesis, forks, params));
    let mut node = launch_many(1, spec, &BackfillProbe::default(),
        Arc::new(Mutex::new(LinkRegistry::default())), DriverConfig::default(),
        BACKFILL_CHUNK, false, ForkHold::default(), BACKFILL_STALL).await?.pop().unwrap();
    let _teardown = Teardown::of([&node]);
    let root = node.inner.provider.sealed_header(0)?.unwrap();
    assert_eq!(root.hash(), input["root"].as_str().unwrap().parse::<B256>()?);
    let goal = input["head"].as_str().unwrap().parse::<B256>()?;
    let mut total = root.difficulty;
    for item in blocks {
        let bytes = hex::decode(item.as_str().unwrap())?;
        let block = SealedBlock::seal_slow(alloy_rlp::decode_exact::<Block>(&bytes)?);
        total += block.difficulty;
        if seed { import(&node, &block).await?; }
    }
    let start = if seed { goal } else { root.hash() };
    wait_for_advertised_head(&node, start).await?;
    assert_eq!(node.inner.provider.best_block_number()?, if seed { blocks.len() as u64 } else { 0 });
    println!("RETC_START {role} {} {start}", root.hash());
    let record = node.network.record();
    assert_eq!(record.tcp_addr().port(), if seed { 30311 } else { 30312 });
    fs::write(format!("{role}.tmp"), hex::encode(record.id))?;
    fs::rename(format!("{role}.tmp"),format!("{role}.id"))?;
    let path = format!("{other}.id");
    for _ in 0..400 {
        if std::path::Path::new(&path).exists() { break; }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    let remote = fs::read_to_string(path)?.parse::<PeerId>()?;
    assert_ne!(remote,record.id);
    if !seed {
        node.inner.network.add_peer(remote,"127.0.0.1:30311".parse()?);
    }
    let connected = tokio::time::timeout(Duration::from_secs(30),node.network.next_session_established()).await;
    if let Ok(Some(id)) = connected {
        assert_eq!(id,remote);
        println!("RETC_LINK {role}");
        for _ in 0..600 {
            assert!(node.inner.network.num_connected_peers()<=1);
            if (!seed || std::path::Path::new("received").exists()) &&
                let Some(head) = node.inner.provider.sealed_header(blocks.len() as u64)? {
                assert_eq!(head.hash(),goal);
                assert_eq!(wait_for_total_difficulty(&node,goal).await?,total);
                if !seed { fs::write("received",b"")?; }
                println!("RETC_DONE {role} {} {} {}",head.number,head.hash(),head.state_root);
                tokio::time::sleep(Duration::from_secs(1)).await;
                return Ok(());
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    }
    println!("RETC_TIMEOUT {role} {}",node.inner.provider.best_block_number()?);
    Ok(())
}
