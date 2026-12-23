using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Ethereum.Test.Base;

[assembly: System.Reflection.AssemblyInformationalVersion("1.0.0+8b187c8ce01590ea60cfae0aa6cc0665bb70c74e")]
[assembly: System.Reflection.AssemblyProduct("Nexus NetC legacy tests")]

// Exercise the Ethereum fork registry shipped in the pinned ECES image.
sealed class NetcLegacy : BlockchainTestBase
{
    static async Task Main()
    {
        using var input = new GZipStream(Console.OpenStandardInput(), CompressionMode.Decompress);
        using var lines = new StreamReader(input);
        int count = 0;
        while (lines.ReadLine() is string line)
        {
            using var doc = JsonDocument.Parse(line, new JsonDocumentOptions { MaxDepth=256 });
            var row = doc.RootElement;
            var id = row.GetProperty("ID").GetString()!;
            if (++count > 512 || id.Length != 64) throw new InvalidDataException();
            string state = "review", reason = "";
            bool loaded = false;
            try
            {
                var selector = row.GetProperty("Selector").GetString()!;
                var data = row.GetProperty("Data");
                if (data.GetProperty("network").GetString() != row.GetProperty("Network").GetString())
                    throw new InvalidDataException("Wrong network");
                string testJson = "{" + JsonSerializer.Serialize(selector) + ":" + data.GetRawText() + "}";
                var fixture = JsonToEthereumTest.ConvertToBlockchainTests(testJson).Single();
                if (fixture.FixtureId != selector || fixture.LoadFailure != null)
                    throw new InvalidDataException(fixture.LoadFailure ?? "Wrong selector");
                loaded = true;
                var result = await new NetcLegacy().RunTest(fixture);
                state = result.Pass ? "passed" : "failed";
                if (!result.Pass) reason = result.Error ?? "Assertion";
            }
            catch (Exception error) when (error is not OutOfMemoryException)
            {
                if (count == 1) Console.Error.WriteLine(error.ToString());
                if (loaded && error.GetType().FullName == "NUnit.Framework.AssertionException")
                    state = "failed";
                reason = error.GetType().Name + ": " + error.Message;
            }
            if (reason.Length > 1024) reason = reason[..1024];
            Console.WriteLine("NEXUS " + JsonSerializer.Serialize(new[] {id,state,reason}));
        }
        if (count == 0) throw new InvalidDataException();
        Console.WriteLine("PASS");
    }
}
