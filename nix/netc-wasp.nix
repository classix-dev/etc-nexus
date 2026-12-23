# NetC: the pinned Nethermind release source with the ETC plugin in plugins/.
{ pkgs, src }:
let
  plugin = import ./netc-plugin.nix { inherit pkgs; };
  project = "plugin/src/Nethermind.EthereumClassic";
in pkgs.callPackage (src + "/nix/package.nix") {
  sourceRevision = src.rev;
  buildDotnetModule = attrs: pkgs.buildDotnetModule (attrs // {
    # Restored and built with the node but left out of its publish step, which
    # would copy the reference assemblies over the real ones.
    testProjectFile = "${project}/Nethermind.EthereumClassic.csproj";
    doCheck = false;
    nugetDeps = map pkgs.dotnetCorePackages.fetchNupkg
      (pkgs.lib.importJSON attrs.nugetDeps ++ pkgs.lib.importJSON ./netc-plugin-deps.json);
    pluginArchive = plugin.archive;
    postPatch = ''
      mkdir plugin
      tar xzf "$pluginArchive" --strip-components=1 -C plugin
    '';
    postInstall = ''
      mapfile -t dlls < <(find ${project}/bin/Release -name Nethermind.EthereumClassic.dll -not -path '*/ref/*')
      test "''${#dlls[@]}" -eq 1
      install -Dm644 -t "$out/lib/nethermind/plugins" "''${dlls[0]}"
      install -Dm644 -t "$out/lib/nethermind/configs" plugin/configs/*.json
      install -Dm644 -t "$out/lib/nethermind/chainspecs" plugin/chainspecs/*.json
    '';
  });
}
