# Evaluated offline in each of the runner's two independent guest stores.
{ source }:
let
  sdk = builtins.storePath "/nix/store/03bclcwk9298rlp9cb4ignnqkbzg3glr-dotnet-sdk-11.0.100";
  shell = builtins.storePath "/nix/store/1cyiaq51190ixf0i9zs3rk4wqrfcxsvl-bash-5.3p20";
  runner = builtins.storePath "/nix/store/f9nqqhjx0bp6yh2y7f9ap8k6zk7x76qs-netc-eces-2.4.0-preview";
in derivation {
  name = "netc-peers.dll";
  system = "x86_64-linux";
  builder = "${shell}/bin/bash";
  src = builtins.toFile "NetcPeers.cs" source;
  args = [ "-ec" ''
    export DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 DOTNET_CLI_TELEMETRY_OPTOUT=1
    dotnet=${sdk}/share/dotnet
    refs=()
    for file in "$dotnet"/packs/Microsoft.AspNetCore.App.Ref/11.0.0/ref/net11.0/{Microsoft.AspNetCore.WebUtilities,Microsoft.Net.Http.Headers}.dll "$dotnet"/packs/Microsoft.NETCore.App.Ref/11.0.0/ref/net11.0/*.dll ${runner}/lib/netc-eces/{Autofac,Ethereum.Test.Base,Nethermind.*}.dll; do
      refs+=("-r:$file")
    done
    "$dotnet/dotnet" "$dotnet/sdk/11.0.100/Roslyn/bincore/csc.dll" -nologo -deterministic -nullable:enable -warnaserror -warnaserror-:1701 -target:exe -out:"$out" "''${refs[@]}" "$src"
  '' ];
}
