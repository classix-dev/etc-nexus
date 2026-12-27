// SPDX-License-Identifier: Apache-2.0
// Adapts the ETC plugin's EtcNode and NoProofSealValidator for two real loopback peers.
using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Threading;
using System.Threading.Tasks;
using System.Text.Json;
using System.Text.Json.Nodes;
using Autofac;
using Nethermind.Api;
using Nethermind.Blockchain;
using Nethermind.Blockchain.Find;
using Nethermind.Blockchain.Synchronization;
using Nethermind.Config;
using Nethermind.Consensus;
using Nethermind.Consensus.Ethash;
using Nethermind.Consensus.Processing;
using Nethermind.Consensus.Validators;
using Nethermind.Core;
using Nethermind.Core.Extensions;
using Nethermind.Core.Test.Builders;
using Nethermind.Core.Test.Modules;
using Nethermind.Crypto;
using Nethermind.EthereumClassic;
using Nethermind.EthereumClassic.Config;
using Nethermind.EthereumClassic.Eces.Test;
using Nethermind.Logging;
using Nethermind.Merge.Plugin;
using Nethermind.Network.Config;
using Nethermind.Network.Rlpx;
using Nethermind.Serialization.FluentRlp;
using Nethermind.Serialization.Json;
using Nethermind.Serialization.Rlp;
using Nethermind.Specs.ChainSpecStyle;
using Nethermind.Stats.Model;
using Nethermind.Synchronization.Peers;
using Nethermind.TxPool;

[assembly: System.Reflection.AssemblyInformationalVersion("1.0.0+8b187c8ce01590ea60cfae0aa6cc0665bb70c74e")]
[assembly: System.Reflection.AssemblyProduct("Nexus NetC loopback")]

sealed class FixtureSeal(EthashSealValidator inner) : ISealValidator
{
    public bool ValidateParams(BlockHeader parent,BlockHeader header,bool isUncle=false) => inner.ValidateParams(parent,header,isUncle);
    public bool ValidateSeal(BlockHeader header,bool force) => true;
    public void HintValidationRange(Guid guid,ulong start,ulong end) { }
}

static class Peers
{
    static IContainer Build(JsonNode input,bool server,SyncConfig sync)
    {
        int port=server?30401:30402;
        var key=server?TestItem.PrivateKeyA:TestItem.PrivateKeyB;
        var config=new ConfigProvider(new NetworkConfig {P2PPort=port,LocalIp="127.0.0.1",ExternalIp="127.0.0.1",FilterPeersByRecentIp=false},
            new InitConfig {BaseDbPath="/tmp/node"+port},sync);
        var chain=EtcNetworks.ForNetwork(input["network"]!.ToString());
        var loaded=new GethGenesisLoader(new EthereumJsonSerializer()).Load(new MemoryStream(JsonSerializer.SerializeToUtf8Bytes(input["genesis"])));
        chain.Genesis=loaded.Genesis!;
        // The plugin's header type keeps the zero base fee in the encoding.
        if(input["network"]!.ToString()=="Wasp")
            chain.Genesis=chain.Genesis.WithReplacedHeader(EtcBlockHeader.From(chain.Genesis.Header));
        chain.Allocations=loaded.Allocations;
        var plugin=new EthereumClassicPlugin(chain,new InitConfig(),new EtcMiningConfig(),new EtcMessConfig(),new EtcValidationConfig(),new MergeConfig()).Module!;
        return new ContainerBuilder().AddModule(new PseudoNethermindModule(chain,config,NullLogManager.Instance))
            .AddModule(new TestEnvironmentModule(key,null){InMemoryNetwork=false})
            .AddModule(plugin)
            .AddSingleton<ISealValidator>(ctx=>new FixtureSeal(new EthashSealValidator(ctx.Resolve<ILogManager>(),
                ctx.Resolve<IDifficultyCalculator>(),ctx.Resolve<ICryptoRandom>(),ctx.Resolve<IEthash>(),ctx.Resolve<ITimestamper>())))
            .AddSingleton<ITxPool>(NullTxPool.Instance)
            .AddSingleton<ILogManager>(NullLogManager.Instance).Build();
    }
    static Block Decode(BlockDecoder decoder,string hex)
    {
        RlpReader reader=new(Bytes.FromHexString(hex));
        return decoder.DecodeComplete(ref reader)!;
    }
    static async Task Main()
    {
        using var cancel=new CancellationTokenSource(TimeSpan.FromSeconds(80));
        var token=cancel.Token;
        var input=JsonNode.Parse(Console.In.ReadToEnd())!;
        bool snap=input["mode"]!.ToString()=="snap";
        await using var server=Build(input,true,new SyncConfig());
        var source=server.Resolve<PseudoNethermindRunner>();
        await source.StartBlockProcessing(token);
        var tree=server.Resolve<IBlockTree>();
        var decoder=server.Resolve<BlockDecoder>();
        var validator=server.Resolve<IBlockValidator>();
        foreach(var item in input["blocks"]!.AsArray())
        {
            var block=Decode(decoder,item!.ToString());
            var parent=tree.FindHeader(block.ParentHash!,BlockTreeLookupOptions.None)!;
            if(!validator.ValidateSuggestedBlock(block,parent,out var error)) throw new InvalidDataException(error);
            tree.SuggestBlock(block);
            while(tree.Head?.Hash!=block.Hash) await Task.Delay(5,token);
        }
        var head=tree.Head!;
        Console.WriteLine($"SOURCE {tree.Genesis!.Hash} {head.Number} {head.Hash} {head.Header.StateRoot}");
        var sync=new SyncConfig {FastSync=snap,SnapSync=snap};
        if(snap && head.Number>64)
        {
            var pivot=tree.FindHeader(head.Number-64)!;
            sync.PivotNumber=pivot.Number;
            sync.PivotHash=pivot.Hash!.ToString();
            sync.PivotTotalDifficulty=pivot.TotalDifficulty!.Value.ToString();
        }
        await using var client=Build(input,false,sync);
        var target=client.Resolve<PseudoNethermindRunner>();
        await target.StartBlockProcessing(token);
        await source.StartNetwork(token);
        await target.StartNetwork(token);
        var remote=server.Resolve<IEnode>();
        await client.Resolve<IRlpxHost>().ConnectAsync(new Node(remote.PublicKey,new IPEndPoint(IPAddress.Loopback,30401)),token);
        var peers=client.Resolve<ISyncPeerPool>();
        while(!peers.AllPeers.Any()) await Task.Delay(10,token);
        Console.WriteLine($"ETH_CONNECTED {input["mode"]} {sync.PivotNumber}");
        var dest=client.Resolve<IBlockTree>();
        while(dest.Head?.Hash!=head.Hash) await Task.Delay(20,token);
        Console.WriteLine($"TARGET {dest.Genesis!.Hash} {dest.Head!.Number} {dest.Head.Hash} {dest.Head.Header.StateRoot}");
    }
}
