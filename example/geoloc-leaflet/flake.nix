{
  description = "ui_cust_comp.Geoloc.leaflet: a custom UI component for the adl-ui form";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "aarch64-darwin" "aarch64-linux" "x86_64-linux" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems
        (system: f nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          name = "ui_cust_comp-geoloc-leaflet";

          # The majors the page is built with. A component builds against
          # the same ones, so a bundle that works here works there.
          packages = with pkgs; [
            nodejs_24
            pnpm_12
            go-task
          ];

          # `uireg` itself is not a package of this flake: it is the
          # registry's own binary, which `task build` writes to its
          # bin directory. UIREG_BIN_DIR names that directory, and the
          # hook puts it on PATH. The default is the place a component
          # inside the uireg checkout sits, two directories under it.
          shellHook = ''
            export UIREG_BIN_DIR="''${UIREG_BIN_DIR:-$PWD/../../bin}"
            if [ -d "$UIREG_BIN_DIR" ]; then
              export PATH="$UIREG_BIN_DIR:$PATH"
            fi
            if ! command -v uireg >/dev/null; then
              echo "uireg is not on PATH. Build it with 'task build' in the uireg"
              echo "  checkout, then set UIREG_BIN_DIR to its bin directory."
            fi
            export UIREG_URL="''${UIREG_URL:-http://127.0.0.1:8099}"
            export UIREG_HOST_PACKAGE="''${UIREG_HOST_PACKAGE:-@host/adl-ui}"
          '';
        };
      });
    };
}
