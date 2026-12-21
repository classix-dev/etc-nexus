using System;
using System.IO;
using System.Reflection;
using System.Text.Json;
using Autofac;
using Ethereum.Test.Base;
using Nethermind.Core;
using Nethermind.Core.Specs;
using Nethermind.Crypto;
using Nethermind.EthereumClassic.Eces.Test;
using Nethermind.Evm;
using Nethermind.TxPool;

// Reuse the pinned runner's decoder and error taxonomy. Its RunTest method
// chooses Ethereum mainnet, so validation here uses the ETC node directly.
static class NetcTransactions
{
    delegate bool Decode(string hex, out Transaction? transaction, out string? error);
    static T Helper<T>(string name) where T : Delegate =>
        typeof(TransactionTestBase).GetMethod(name, BindingFlags.NonPublic | BindingFlags.Static)!.CreateDelegate<T>();

    static void Main()
    {
        var decode = Helper<Decode>("TryDecode");
        var matches = Helper<Func<string,string,bool>>("ExceptionMatches");
        var chain = EtcNetworks.ForNetwork("Wasp");
        using var node = EtcNode.Build(chain);
        var spec = node.Resolve<ISpecProvider>().GetSpec(1UL, 1UL);
        var validator = node.Resolve<ITxValidator>();
        const string root = "/fixtures/transaction_tests";
        foreach (var file in Directory.EnumerateFiles(root, "*.json", SearchOption.AllDirectories))
        {
            using var doc = JsonDocument.Parse(File.ReadAllBytes(file));
            foreach (var item in doc.RootElement.EnumerateObject())
            {
                var expected = item.Value.GetProperty("result").GetProperty("Wasp");
                var hex = item.Value.GetProperty("txbytes").GetString()!;
                bool decoded = decode(hex, out var tx, out var error);
                if (decoded) error = validator.IsWellFormed(tx!, spec).Error;
                bool pass;
                if (expected.TryGetProperty("exception", out var ex))
                    pass = !string.IsNullOrEmpty(error) && matches(ex.GetString()!, error);
                else
                    pass = decoded && error == null &&
                        tx!.Hash!.ToString().Equals(expected.GetProperty("hash").GetString(), StringComparison.OrdinalIgnoreCase) &&
                        node.Resolve<IEthereumEcdsa>().RecoverAddress(tx)!.ToString().Equals(expected.GetProperty("sender").GetString(), StringComparison.OrdinalIgnoreCase) &&
                        IntrinsicGasCalculator.Calculate(tx, spec).MinimalGas == Convert.ToUInt64(expected.GetProperty("intrinsicGas").GetString(),16);
                Console.WriteLine(JsonSerializer.Serialize(new { path = Path.GetRelativePath("/fixtures",file), selector=item.Name, pass, error }));
            }
        }
    }
}
