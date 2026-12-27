using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Autofac;
using Microsoft.AspNetCore.WebUtilities;
using Nethermind.Blockchain;
using Nethermind.Blockchain.Find;
using Nethermind.Consensus;
using Nethermind.Consensus.Processing;
using Nethermind.Consensus.Validators;
using Nethermind.Core;
using Nethermind.Core.Exceptions;
using Nethermind.EthereumClassic;
using Nethermind.EthereumClassic.Eces.Test;
using Nethermind.Serialization.FluentRlp;
using Nethermind.Serialization.Json;
using Nethermind.Serialization.Rlp;
using Nethermind.Specs.ChainSpecStyle;

[assembly: System.Reflection.AssemblyInformationalVersion("1.0.0+8b187c8ce01590ea60cfae0aa6cc0665bb70c74e")]
[assembly: System.Reflection.AssemblyProduct("Nexus NetC Hive adapter")]
// Local controller for consensus-wasp. The simulator retains the expected hashes.
static class NetcHive
{
    static readonly Dictionary<int,string> names = new();
    static int active;
    static bool loader, genesisRead, latestRead;
    static string genesis="", latest="";
    static void Check(bool ok) { if (!ok) throw new InvalidDataException("unexpected Hive request"); }
    static Block Decode(BlockDecoder decoder, byte[] bytes)
    {
        RlpReader reader = new(bytes);
        return decoder.DecodeComplete(ref reader) ?? throw new InvalidDataException("empty block");
    }
    static async Task Import(HttpListenerRequest request)
    {
        string boundary=request.ContentType!.Split("boundary=")[1];
        Check(boundary.Length==60);
        var reader=new MultipartReader(boundary,request.InputStream){BodyLengthLimit=128L<<20};
        var parts=new Dictionary<string,byte[]>();
        while(await reader.ReadNextSectionAsync() is {} section)
        {
            var buffer=new MemoryStream();
            await section.Body.CopyToAsync(buffer);
            parts.Add(section.GetContentDispositionHeader()!.Name.Value!.Trim('"'),buffer.ToArray());
        }
        var cfg=JsonNode.Parse(parts["config"])!;
        var env=cfg["environment"]!;
        string height=env["HIVE_ETC_WASP_BLOCK"]!.ToString();
        Check(cfg["client"]!.ToString()=="netc" && env["HIVE_CHAIN_ID"]!.ToString()=="61" &&
              env["HIVE_SKIP_POW"]!.ToString()=="1" && env["HIVE_ETC_SPIRAL_BLOCK"]!.ToString()=="0" &&
              (height=="0" || height=="5"));
        var chain=EtcNetworks.ForNetwork(height=="0"?"Wasp":"SpiralToWaspAt5");
        var raw=JsonNode.Parse(parts["/genesis.json"])!;
        raw["config"]=new JsonObject { ["chainId"]=61 };
        var input=new GethGenesisLoader(new EthereumJsonSerializer()).Load(new MemoryStream(JsonSerializer.SerializeToUtf8Bytes(raw)));
        chain.Genesis=input.Genesis!;
        // The plugin's header type keeps the zero base fee in the encoding.
        if(height=="0") chain.Genesis=chain.Genesis.WithReplacedHeader(EtcBlockHeader.From(chain.Genesis.Header));
        chain.Allocations=input.Allocations;
        await using var node=EtcNode.Build(chain);
        var processing=node.Resolve<IMainProcessingContext>();
        var tree=node.Resolve<IBlockTree>();
        var decoder=node.Resolve<BlockDecoder>();
        var validator=node.Resolve<IBlockValidator>();
        processing.BlockProcessingQueue.Start();
        try
        {
            processing.GenesisLoader.Load();
            genesis=tree.Genesis!.Hash!.ToString();
            for(int n=1;n<=parts.Count-2;n++)
            {
                var bytes=parts[$"/blocks/{n:D4}.rlp"];
                Block block;
                try { block=Decode(decoder,bytes); }
                catch(RlpReaderException) { continue; }
                var parent=tree.FindHeader(block.ParentHash!,BlockTreeLookupOptions.None);
                if(parent==null || !validator.ValidateSuggestedBlock(block,parent,out _)) continue;
                try { tree.SuggestBlock(block); }
                catch(InvalidBlockException) { }
            }
        }
        finally { await processing.BlockProcessingQueue.StopAsync(true); }
        latest=tree.RetrieveHeadBlock()!.Hash!.ToString();
        genesisRead=latestRead=false;
    }

    static async Task<object> Serve(HttpListenerRequest r)
    {
        string path=r.Url!.AbsolutePath;
        if(r.HttpMethod=="GET" && path=="/clients") return new[]{new{name="netc",meta=new{roles=new[]{"etc-wasp"}}}};
        if(r.HttpMethod=="DELETE" && path=="/testsuite/1") return true;
        Check(r.HttpMethod=="POST");
        if(path.EndsWith("/node",StringComparison.Ordinal))
        {
            int id=int.Parse(path.Split('/')[4]);
            Check(id>1 && names.ContainsKey(id) && active==0 && path==$"/testsuite/1/test/{id}/node");
            await Import(r);
            active=id;
            return new{id="netc",ip="127.0.0.1"};
        }
        var j=(await JsonNode.ParseAsync(r.InputStream))!;
        if(path=="/" && r.LocalEndPoint.Port==8545)
        {
            Check(active>1 && j["method"]!.ToString()=="eth_getBlockByNumber" && !(bool)j["params"]![1]!);
            string tag=j["params"]![0]!.ToString();
            Check(tag=="0x0" || tag=="latest");
            genesisRead|=tag=="0x0";
            latestRead|=tag=="latest";
            return new{jsonrpc="2.0",id=j["id"],result=new{hash=tag=="0x0"?genesis:latest}};
        }
        if(path=="/testsuite"){ Check(j["name"]!.ToString()=="consensus-wasp"); return 1; }
        if(path=="/testsuite/1/test")
        {
            int id=names.Count+1;
            names.Add(id,j["name"]!.ToString());
            return id;
        }
        if(path=="/testsuite/1/test/1") { loader=(bool)j["pass"]!; return true; }
        Check(active>1 && genesisRead && path==$"/testsuite/1/test/{active}");
        Console.WriteLine("NEXUS_HIVE "+JsonSerializer.Serialize(new{name=names[active],pass=j["pass"],details=j["details"],genesis,latest,checkedLatest=latestRead}));
        active=0;
        return true;
    }

    static async Task Main()
    {
        using var server=new HttpListener();
        server.Prefixes.Add("http://127.0.0.1:8545/");
        server.Prefixes.Add("http://127.0.0.1:18545/");
        server.Start();
        var start=new ProcessStartInfo("/simulator"){UseShellExecute=false};
        start.Environment["HIVE_SIMULATOR"]="http://127.0.0.1:18545";
        start.Environment["TESTPATH"]="/cases";
        start.Environment["HIVE_TEST_PATTERN"]="^consensus-wasp$/.*";
        start.Environment["GOMAXPROCS"]="2";
        using var sim=Process.Start(start)!;
        var done=sim.WaitForExitAsync();
        while(!done.IsCompleted)
        {
            var next=server.GetContextAsync();
            if(await Task.WhenAny(next,done)==done) break;
            var ctx=await next;
            var body=JsonSerializer.SerializeToUtf8Bytes(await Serve(ctx.Request));
            ctx.Response.ContentType="application/json";
            ctx.Response.Close(body,false);
        }
        Check(sim.ExitCode==0 && loader && active==0 && names.Count>1);
        Console.WriteLine("NEXUS_LOADER_OK");
    }
}
