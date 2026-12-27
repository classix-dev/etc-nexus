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
        int port=server?30311:30312;
        var key=server?TestItem.PrivateKeyA:TestItem.PrivateKeyB;
        var config=new ConfigProvider(new NetworkConfig {P2PPort=port,LocalIp="127.0.0.1",ExternalIp="127.0.0.1",FilterPeersByRecentIp=false},
            new InitConfig {BaseDbPath="/tmp/node"+port},sync);
        var chain=EtcNetworks.ForNetwork(input["network"]!.ToString());
        chain.NetworkId=61921712;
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
        using var cancel=new CancellationTokenSource(TimeSpan.FromSeconds(125));
        var token=cancel.Token;
        var input=JsonNode.Parse(Console.In.ReadToEnd())!;
        string role=input["role"]!.ToString();
        if(role!="seed" && role!="sink") throw new InvalidDataException();
        bool seed=role=="seed";
        string other=seed?"sink":"seed";
        bool snap=!seed && input["mode"]!.ToString()=="snap";
        var sync=new SyncConfig {FastSync=snap,SnapSync=snap};
        var blocks=input["blocks"]!.AsArray();
        if(blocks.Count!=6 && blocks.Count!=257) throw new InvalidDataException();
        if(snap && blocks.Count==257)
        {
            sync.PivotNumber=193;
            sync.PivotHash=input["pivot"]!.ToString();
            sync.PivotTotalDifficulty=input["td"]!.ToString();
        }
        await using var node=Build(input,seed,sync);
        var runner=node.Resolve<PseudoNethermindRunner>();
        await runner.StartBlockProcessing(token);
        var tree=node.Resolve<IBlockTree>();
        var decoder=node.Resolve<BlockDecoder>();
        var validator=node.Resolve<IBlockValidator>();
        if(seed) foreach(var item in blocks)
        {
            var block=Decode(decoder,item!.ToString());
            var parent=tree.FindHeader(block.ParentHash!,BlockTreeLookupOptions.None)!;
            if(!validator.ValidateSuggestedBlock(block,parent,out var error)) throw new InvalidDataException(error);
            tree.SuggestBlock(block);
            while(tree.Head?.Hash!=block.Hash) await Task.Delay(5,token);
        }
        Console.WriteLine($"NET_START {role} {tree.Genesis!.Hash} {tree.Head!.Number} {tree.Head.Hash} {sync.PivotNumber}");
        await runner.StartNetwork(token);
        var local=node.Resolve<IEnode>().PublicKey.ToString(false);
        File.WriteAllText(role+".tmp",local);
        File.Move(role+".tmp",role+".id");
        while(!File.Exists(other+".id")) await Task.Delay(50,token);
        var remote=new Nethermind.Core.Crypto.PublicKey(File.ReadAllText(other+".id"));
        if(!seed) await node.Resolve<IRlpxHost>().ConnectAsync(new Node(remote,new IPEndPoint(IPAddress.Loopback,30311)),token);
        var peers=node.Resolve<ISyncPeerPool>();
        bool linked=false;
        for(int i=0;i<900;i++)
        {
            if(!linked && peers.AllPeers.Any())
            {
                if(peers.AllPeers.Count()!=1) throw new InvalidDataException();
                linked=true;
                Console.WriteLine("NET_LINK "+role);
            }
            if(linked && (seed?File.Exists("received"):tree.Head?.Number==(ulong)blocks.Count))
            {
                if(!seed) File.WriteAllText("received","");
                Console.WriteLine($"NET_DONE {role} {tree.Head!.Number} {tree.Head.Hash} {tree.Head.Header.StateRoot}");
                await Task.Delay(1000,token);
                return;
            }
            await Task.Delay(100,token);
        }
        Console.WriteLine($"NET_TIMEOUT {role} {tree.Head!.Number} {tree.Head.Hash}");
    }
}
