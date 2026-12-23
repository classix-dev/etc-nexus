using System;
using System.Collections.Generic;
using System.Reflection;
using System.Text;
using NUnit.Framework.Api;
using NUnit.Framework.Interfaces;
using NUnit.Framework.Internal;

[assembly: AssemblyInformationalVersion("1.0.0+8b187c8ce01590ea60cfae0aa6cc0665bb70c74e")]
[assembly: AssemblyProduct("Nexus NetC network tests")]

static class NetworkSuite
{
    static int Main()
    {
        var runner=new NUnitTestAssemblyRunner(new DefaultTestAssemblyBuilder());
        var tree=runner.Load(Assembly.GetExecutingAssembly(),new Dictionary<string,object>{
            ["NumberOfTestWorkers"]=4,["RandomSeed"]=41761
        });
        if(tree.TestCaseCount==0) throw new InvalidOperationException("empty test inventory");
        Console.WriteLine("NEXUS_COUNT "+tree.TestCaseCount);
        var result=runner.Run(TestListener.NULL,TestFilter.FromXml("<filter><test>Nethermind.Network.Test.P2P.Subprotocols.Snap.V1.Snap1ProtocolHandlerTests.Test_response_bytes_reset_on_error</test></filter>"));
        Console.WriteLine("NEXUS_RESULTS "+Convert.ToBase64String(Encoding.UTF8.GetBytes(result.ToXml(true).OuterXml)));
        return result.FailCount==0 ? 0 : 1;
    }
}
