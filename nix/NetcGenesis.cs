// SPDX-License-Identifier: Apache-2.0
using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using Autofac;
using Nethermind.Api;
using Nethermind.Blockchain;
using Nethermind.Config;
using Nethermind.Core;
using Nethermind.Core.Extensions;
using Nethermind.Core.Test.Builders;
using Nethermind.Core.Test.Modules;
using Nethermind.Logging;
using Nethermind.Serialization.Json;
using Nethermind.Specs.ChainSpecStyle;

[assembly: System.Reflection.AssemblyInformationalVersion("1.0.0+2d17f40b35a54049139dd49d277a1f65b7eaa641")]
[assembly: System.Reflection.AssemblyProduct("Nexus NetC genesis")]

static class GenesisProbe
{
    static async Task Main()
    {
        using var cancel = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        var config = new ConfigProvider(new InitConfig { BaseDbPath = "/tmp/genesis" });
        var chain = new ChainSpecLoader(new EthereumJsonSerializer(), LimboLogs.Instance).Load(Console.OpenStandardInput());
        await using var container = new ContainerBuilder()
            .AddModule(new PseudoNethermindModule(chain, config, NullLogManager.Instance))
            .AddModule(new TestEnvironmentModule(TestItem.PrivateKeyA, null) { InMemoryNetwork = true })
            .AddSingleton<ILogManager>(NullLogManager.Instance).Build();
        await container.Resolve<PseudoNethermindRunner>().StartBlockProcessing(cancel.Token);
        var tree = container.Resolve<IBlockTree>();
        if (tree.Head?.Number != 0 || tree.Genesis?.Hash is null || tree.Head.Hash != tree.Genesis.Hash)
            throw new InvalidDataException("Invalid genesis head");
        Console.WriteLine($"GENESIS {tree.Genesis.Hash}");
    }
}
