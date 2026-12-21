
// Use RetC's own private-chain test harness and its sampled seal policy.
#[tokio::test(flavor = "multi_thread")]
async fn nexus_full_sync() -> eyre::Result<()> {
    let count: u64 = std::env::var("NEXUS_BLOCKS")?.parse()?;
    assert!(matches!(count, 6 | 257));
    let probe = BackfillProbe::default();
    let links = LinkRegistry::default();
    let (mut source, mut follower) = launch_pair(&probe, &links).await?;
    let _teardown = Teardown::of([&source, &follower]);
    let genesis = source.inner.provider.sealed_header(0)?.unwrap();
    assert_eq!(genesis.hash(), follower.inner.provider.sealed_header(0)?.unwrap().hash());
    let (head, td) = build_chain(&source, count).await?;
    assert_eq!(head.number, count);
    assert_eq!(head.base_fee_per_gas, Some(0));
    assert_eq!(wait_for_total_difficulty(&source, head.hash()).await?, td);
    wait_for_advertised_head(&source, head.hash()).await?;
    assert!(follower.inner.provider.sealed_header(1)?.is_none());
    follower.connect(&mut source).await;
    follower.wait_for_head(head.hash()).await?;
    assert_eq!(wait_for_total_difficulty(&follower, head.hash()).await?, td);
    let synced = follower.inner.provider.sealed_header(count)?.unwrap();
    assert_eq!(synced.hash(), head.hash());
    assert_eq!(synced.state_root, head.state_root);
    for node in [&source, &follower] {
        assert_eq!(node.inner.provider.sealed_header(4)?.unwrap().base_fee_per_gas, None);
        assert_eq!(node.inner.provider.sealed_header(5)?.unwrap().base_fee_per_gas, Some(0));
    }
    println!("NEXUS_PAIR {count} {} {} {} {} {}", genesis.hash(), head.hash(),
             synced.hash(), head.state_root, synced.state_root);
    Ok(())
}
