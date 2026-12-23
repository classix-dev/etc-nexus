# The ETC plugin of NetC, pinned by revision. The node and the ECES runner share it.
{ pkgs }:
rec {
  rev = "8e1d27477d2b45f1701e9486802bf8df1559d57e";
  archive = pkgs.fetchurl {
    name = "ethereumclassic-${rev}.tar.gz";
    url = "https://codeload.github.com/nethermindEtc/nethermind-etc-plugin/tar.gz/${rev}";
    sha256 = "2dfaf79cc0dda1421fb36ede69874baecffef76dc33977e382280bac0e9d4a86";
  };
}
