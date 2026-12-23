# Evaluated offline in each of the runner's two independent guest stores.
{ source }:
let
  sdk = builtins.storePath "/nix/store/03bclcwk9298rlp9cb4ignnqkbzg3glr-dotnet-sdk-11.0.100";
  shell = builtins.storePath "/nix/store/1cyiaq51190ixf0i9zs3rk4wqrfcxsvl-bash-5.3p20";
  srcTree = builtins.storePath "/nix/store/nmck0zxdq22pq3fj4ds4kr6kgd534l1s-source";
  utils = builtins.storePath "/nix/store/g57zg1bh6jvpzvzdpn0x6dlkcdfh55wm-coreutils-9.12";
  runner = builtins.storePath "/nix/store/10vj1schrrgcpr6gyacfy5mnihmkr7al-netc-eces-2.3.0";
in derivation {
  name = "netc-network";
  system = "x86_64-linux";
  builder = "${shell}/bin/bash";
  src = builtins.toFile "NetcNetwork.cs" source;
  args = [ "-ec" ''
    export DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 DOTNET_CLI_TELEMETRY_OPTOUT=1
    dotnet=${sdk}/share/dotnet
    refs=()
    for file in "$dotnet"/packs/Microsoft.AspNetCore.App.Ref/11.0.0/ref/net11.0/Microsoft.Extensions.ObjectPool.dll "$dotnet"/packs/Microsoft.NETCore.App.Ref/11.0.0/ref/net11.0/*.dll ${runner}/lib/netc-eces/{Autofac,NSubstitute,nunit.framework,nunit.framework.legacy,DotNetty.*,Ckzg.Bindings,Nethermind.*}.dll; do
      refs+=("-r:$file")
    done
    ${utils}/bin/mkdir "$out"
    cd ${srcTree}/src/Nethermind/Nethermind.Network.Test
    shopt -s globstar
    # Test-only control. Keep the real stall and assertions, also advance the injected clock.
    fixture=P2P/Subprotocols/Snap/V1/Snap1ProtocolHandlerTests.cs
    echo "4a69288bafbc5eeaf17ba58014811a3c6d67ab6b8b8748219c16f75a5ac5a4e1  $fixture" | ${utils}/bin/sha256sum -c -
    sources=()
    for file in P2P/Subprotocols/**/*.cs; do
      if [[ "$file" != "$fixture" ]]; then sources+=("$file"); fi
    done
    control="$TMPDIR/Snap1ProtocolHandlerTests.cs"
    while IFS= read -r line || [[ -n "$line" ]]; do
      if [[ "$line" == *'_timeProvider.Advance(VirtualLatency);'* ]]; then
        line='                        _timeProvider.Advance(VirtualLatency + RealTimeStall);'
      fi
      printf '%s\n' "$line"
    done < "$fixture" > "$control"
    "$dotnet/dotnet" "$dotnet/sdk/11.0.100/Roslyn/bincore/csc.dll" -nologo -deterministic -unsafe -nullable:annotations -nowarn:1701 -target:exe -out:"$out/Nethermind.Network.Test.dll" "''${refs[@]}" "$src" \
      Builders/*.cs P2P/SerializerTester.cs P2P/ByteArrayListLimitTester.cs "''${sources[@]}" "$control" \
      PeerManagerTests.cs ProtocolsManagerTests.cs RlpxHostIntegrationTests.cs P2P/P2PProtocolHandlerTests.cs Rlpx/TestWrappers/*.cs PooledBufferLeakDetector.cs DisposableByteBuffer.cs MessageSerializationServiceExtensions.cs MessageSerializerExtensions.cs \
      NetTestVectors.cs RecordingProtocolHandler.cs TestNodeSource.cs TestRandom.cs
  '' ];
}
