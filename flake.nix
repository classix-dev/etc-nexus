{
  description = "Nexus offline ETC client and WASP fixture packages";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    etc-nix.url = "github:classix-dev/etc-nix/1d2c4ebbbdc9c01cec56f842fce0151b90b1e2b2";
    etc-nix.inputs.nixpkgs.follows = "nixpkgs";
    hive.url = "github:IstoraMandiri/hive/701402d1bdbfe32437b81d37d1c60f2e7a7a9a51";
    hive.flake = false;
    retc.url = "github:reth-etc/retc/43084355d5ebc02b66c094d78e98632bd7cd97c9";
    retc.flake = false;
    retc-wasp.url = "github:reth-etc/retc/cee060d354d19ab1cf11384bbd2da5a9573a5753";
    retc-wasp.flake = false;
    core-geth-wasp.url = "github:etclabscore/core-geth/c15da84cdf026b32667854ad29c2bebf654b9b91";
    core-geth-wasp.flake = false;
    getc-wasp.url = "github:go-ethereum-classic/go-ethereum-classic/2619a5e4146129cc7a13e613eb5102b6c23715a2";
    getc-wasp.flake = false;
    fukuii-wasp.url = "github:chippr-robotics/fukuii/88fc5483737d23ad61dca233cb3b272102f6568d";
    fukuii-wasp.flake = false;
    # NetC is the Nethermind 2.3.0 release source, unpatched, plus the ETC plugin (nix/netc-plugin.nix).
    netc-wasp.url = "github:NethermindEth/nethermind/8b187c8ce01590ea60cfae0aa6cc0665bb70c74e";
    netc-wasp.flake = false;
  };

  outputs = inputs@{ nixpkgs, etc-nix, ... }:
    let
      system = "x86_64-linux";
      overlay = final: prev: {
        nexus = import ./nix/packages.nix { pkgs = final; inherit inputs; };
      };
      pkgs = import nixpkgs {
        inherit system;
        overlays = [ etc-nix.overlays.default overlay ];
      };
    in {
      overlays.default = nixpkgs.lib.composeManyExtensions [ etc-nix.overlays.default overlay ];
      packages.${system} = pkgs.nexus // {
        fukuii-wasp = import ./nix/fukuii-wasp.nix { inherit pkgs; src = inputs.fukuii-wasp; };
        getc-devp2p = import ./nix/getc-devp2p.nix pkgs.nexus.getc-wasp;
      };
    };
}
