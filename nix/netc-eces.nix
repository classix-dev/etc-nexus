# Compile the plugin's native ECES executable against our pinned Nethermind source.
{ pkgs, src }:
let
  rev = "b5555aa6bc7168ecbc352a22ee668a0e7b2e3115";
  archive = pkgs.fetchurl {
    name = "ethereumclassic-${rev}.tar.gz";
    url = "https://codeload.github.com/diega/nethermind-etc-plugin/tar.gz/${rev}";
    sha256 = "6002a3fddfbdac83b25023e1460f082fe00dd06c09a4be35d70575ddcd848de1";
  };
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
    pluginArchive = archive;
    postPatch = ''
      mkdir plugin
      tar xzf "$pluginArchive" --strip-components=1 -C plugin
      export NETHERMIND_SOURCE="$PWD"
      grep -Fx 'f9f09fd5df0735736113e1c33f87a85eb5ce1a813b90b7e6fc5c5dbb5b48d0a4  tests-wasp@v0.1.0/fixtures.tar.gz' plugin/eces-fixtures.sha256
    '';
  });
}
