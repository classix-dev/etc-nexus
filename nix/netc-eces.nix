# Compile the plugin's native ECES executable against our pinned Nethermind source.
{ pkgs, src }:
let
  plugin = import ./netc-plugin.nix { inherit pkgs; };
  name = "Nethermind.EthereumClassic.Eces.Test";
in pkgs.callPackage (src + "/nix/package.nix") {
  sourceRevision = src.rev;
  buildDotnetModule = attrs: pkgs.buildDotnetModule (attrs // {
    pname = "netc-eces";
    projectFile = "plugin/test/${name}/${name}.csproj";
    executables = [ name ];
    doCheck = false;
    nugetDeps = map pkgs.dotnetCorePackages.fetchNupkg
      (pkgs.lib.importJSON attrs.nugetDeps ++ pkgs.lib.importJSON ./netc-test-deps.json);
    pluginArchive = plugin.archive;
    postPatch = ''
      mkdir plugin
      tar xzf "$pluginArchive" --strip-components=1 -C plugin
      export NETHERMIND_SOURCE="$PWD"
      grep -Fx 'f9f09fd5df0735736113e1c33f87a85eb5ce1a813b90b7e6fc5c5dbb5b48d0a4  tests-wasp@v0.1.0/fixtures.tar.gz' plugin/eces-fixtures.sha256
    '';
  });
}
