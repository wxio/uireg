{
  description = "uireg: the component registry, its CLI and its scaffold";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    flake-utils.url = "github:numtide/flake-utils";

    # md-table-fmt, prompt-history-record, prompt-history-guard and
    # notify: the commands prek.toml, .claude/settings.json and
    # .agents/hooks.json call.
    # `follows` makes one nixpkgs build both flakes, so there is one Go
    # toolchain in the closure. `nix flake update repo-tools` bumps
    # them.
    repo-tools.url = "github:wxio/repo-tools";
    repo-tools.inputs.nixpkgs.follows = "nixpkgs";
  };

  outputs =
    { nixpkgs, flake-utils, repo-tools, ... }:
    flake-utils.lib.eachSystem [ "aarch64-darwin" "x86_64-linux" ] (
      system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
        # The ADL compiler, from its release bindist: `adlc`, which
        # `task adl` runs over adl/uireg.adl. It is not in nixpkgs, and
        # no bindist exists for aarch64-linux.
        adl = pkgs.callPackage (
          {
            lib,
            stdenv,
            fetchurl,
            unzip,
            patchelf,
            gmp,
          }:
          let
            version = "1.2.3";
            src = fetchurl (
              if stdenv.isDarwin && stdenv.hostPlatform.isAarch64 then
                {
                  url = "https://github.com/adl-lang/adl/releases/download/v${version}/adl-bindist-${version}-macos-arm64.zip";
                  sha256 = "sha256-IAdm+tWqRwkoCWfMn69KIdG6rAztRU+aZDQTGGWfZJY=";
                }
              else if stdenv.isLinux && stdenv.hostPlatform.isx86_64 then
                {
                  url = "https://github.com/adl-lang/adl/releases/download/v${version}/adl-bindist-${version}-linux-x64.zip";
                  sha256 = "sha256-5V/RU8LV78NkcE3pu9fkMvbjb184QYO33MjqRtlQPJE=";
                }
              else
                throw "adl: unsupported platform ${stdenv.hostPlatform.system}, only macos-arm64 and linux-x64 are available"
            );
          in
          stdenv.mkDerivation {
            pname = "adl";
            inherit version src;

            nativeBuildInputs = [ unzip ] ++ lib.optional stdenv.hostPlatform.isLinux patchelf;
            sourceRoot = ".";

            installPhase = ''
              mkdir -p $out/bin $out/lib
              cp bin/adlc $out/bin/
              cp -r lib/* $out/lib/
              chmod +x $out/bin/*
            '';

            # The linux bindist needs two rewrites. adlc is a Haskell
            # binary, so it reads libgmp, and the zip ships no copy:
            # without the rpath adlc exits 127 with "libgmp.so.10:
            # cannot open shared object file". Its interpreter is
            # /lib64/ld-linux-x86-64.so.2, which a NixOS without
            # nix-ld does not have, so the interpreter moves to this
            # stdenv's.
            #
            # **Set the rpath first, then the interpreter.** The other
            # order gives a binary that segmentation faults at once,
            # and that is the order autoPatchelfHook uses, which is
            # why the hook is not here.
            postFixup = lib.optionalString stdenv.hostPlatform.isLinux ''
              patchelf --set-rpath ${lib.makeLibraryPath [ gmp ]} $out/bin/adlc
              patchelf --set-interpreter \
                "$(cat ${stdenv.cc}/nix-support/dynamic-linker)" $out/bin/adlc
            '';

            meta = {
              description = "Helix ADL tool";
              platforms = [
                "aarch64-darwin"
                "x86_64-linux"
              ];
            };
          }
        ) { };
        # The Google Antigravity CLI, an agent a person drives from the
        # terminal. nixpkgs has no package for it: the `antigravity`
        # attribute there is the Antigravity IDE, an Electron
        # application that ships no `agy`. So this takes the upstream
        # GitHub binary release, in adl's pattern above.
        #
        # **The command is `agy`.** The archive holds one file, named
        # `antigravity`, and upstream's install script renames it. Every
        # line of the CLI's own help reads `agy`, so the shell installs
        # that name and the docs follow it.
        #
        # **The pin holds, and the CLI self-updates.** There is one off
        # switch, AGY_CLI_DISABLE_AUTO_UPDATE=true, and it is not needed
        # here: from a store path the updater finds its directory read
        # only and skips the update, writing no copy elsewhere. Bump
        # `antigravityVersion` and all four hashes together;
        # `nix store prefetch-file --json <url>` prints each.
        antigravityVersion = "1.5.19";
        antigravityPlatforms = [
          "aarch64-darwin"
          "x86_64-darwin"
          "aarch64-linux"
          "x86_64-linux"
        ];
        antigravity = pkgs.callPackage (
          {
            lib,
            stdenv,
            fetchurl,
            patchelf,
          }:
          let
            version = antigravityVersion;
            asset = name: {
              url = "https://github.com/google-antigravity/antigravity-cli/releases/download/${version}/${name}";
            };
            src = fetchurl (
              if stdenv.hostPlatform.isDarwin && stdenv.hostPlatform.isAarch64 then
                (asset "agy_cli_mac_arm64.tar.gz")
                // {
                  sha256 = "sha256-TxYDyd6MmTqDoS7Aa3NCtvt8J4U+nZ+2x4YoZGHR/1A=";
                }
              else if stdenv.hostPlatform.isDarwin && stdenv.hostPlatform.isx86_64 then
                (asset "agy_cli_mac_x64.tar.gz")
                // {
                  sha256 = "sha256-qFBycpY9WpPxi+3ln2uh78KfaXihk6TuXJrTmiR7mT4=";
                }
              else if stdenv.hostPlatform.isLinux && stdenv.hostPlatform.isAarch64 then
                (asset "agy_cli_linux_arm64.tar.gz")
                // {
                  sha256 = "sha256-qjFv9FsNQLSe2D0p44ZYV/ygwSXzUPu508HLmmQLScQ=";
                }
              else if stdenv.hostPlatform.isLinux && stdenv.hostPlatform.isx86_64 then
                (asset "agy_cli_linux_x64.tar.gz")
                // {
                  sha256 = "sha256-lxpKpwf7CIbU4d9fH1C617AapJLQsfE99Op0AultrpA=";
                }
              else
                throw "antigravity: unsupported platform ${stdenv.hostPlatform.system}, only mac-arm64, mac-x64, linux-arm64 and linux-x64 are available"
            );
          in
          stdenv.mkDerivation {
            pname = "antigravity-cli";
            inherit version src;

            nativeBuildInputs = lib.optional stdenv.hostPlatform.isLinux patchelf;
            # The archive holds one file and no directory, so there is
            # no source root to find.
            sourceRoot = ".";

            installPhase = ''
              mkdir -p $out/bin
              cp antigravity $out/bin/agy
              chmod +x $out/bin/agy
            '';

            # 281 MiB of Go binary, already stripped upstream. The
            # fixup phase's strip buys nothing and risks the pclntab.
            dontStrip = true;

            # The linux asset is a dynamically linked PIE whose
            # interpreter is /lib64/ld-linux-x86-64.so.2, which a NixOS
            # without nix-ld does not have. It needs glibc alone.
            #
            # **Set the rpath first, then the interpreter**, as adl
            # does. The other order gives a binary that segmentation
            # faults at once.
            postFixup = lib.optionalString stdenv.hostPlatform.isLinux ''
              patchelf --set-rpath ${lib.makeLibraryPath [ stdenv.cc.libc ]} $out/bin/agy
              patchelf --set-interpreter \
                "$(cat ${stdenv.cc}/nix-support/dynamic-linker)" $out/bin/agy
            '';

            meta = {
              description = "The Google Antigravity CLI, the agent `agy`";
              homepage = "https://antigravity.google/cli";
              mainProgram = "agy";
              platforms = antigravityPlatforms;
            };
          }
        ) { };
        # The shell's aliases, as scripts, in one directory.
        #
        # A shell alias cannot come from a flake: `nix develop` runs
        # the shellHook in bash, and direnv reads the variables the
        # hook left and throws the shell away. A script on PATH
        # survives both, and works in zsh, bash and fish alike. So
        # each line below is a one-line program, not an alias, and the
        # flake is the one place they are written.
        #
        # **The directory goes at the front of PATH**, in the
        # shellHook of the default shell, and not in the packages
        # list. `cc` is the C compiler of this stdenv, which is on
        # PATH already, and a package added the usual way loses to it.
        # The `ci` shell gets none of them, so a build there calls the
        # compiler it means.
        #
        # A command named here is resolved at **run time**, from the
        # PATH of the person who typed it. `git` is in the shell;
        # `claude` is not, and is theirs.
        alias =
          name: command:
          pkgs.writeShellScriptBin name ''
            exec ${command} "$@"
          '';
        devAliases = pkgs.symlinkJoin {
          name = "uireg-aliases";
          paths = [
            (alias "st" "git status --short --branch")
            (alias "lg" "git log --oneline --graph --decorate -20")
            (alias "d" "git diff")
            (alias "ds" "git diff --staged")
            # cc commits the index in one shot. `/commit` is the skill
            # at .claude/skills/commit/SKILL.md, and git is the only
            # tool it is given.
            (alias "cc" ''claude -p "/commit" --allowedTools "Bash(git *)" --model haiku'')
            # acc is the Antigravity equivalent of cc: comment and commit
            # the index through the skill at .agents/skills/acc/SKILL.md.
            (alias "acc" ''agy -p "/acc" --model gemini-4-hydrogen --effort high'')
          ];
        };
        devPackages = (with pkgs; [
          # The protocol's compiler: adl/uireg.adl to Go.
          adl
          # The Go modules of go.work: the registry, the CLI, the
          # scaffold. go.mod at the root asks for 1.27.1.
          go_1_27
          # The task runner, for Taskfile.yml.
          go-task
          # example/ holds three component packages, each a pnpm
          # workspace of its own. A component builds against the
          # majors the page is built with.
          nodejs_24
          pnpm_12
          # prek runs the git hooks of prek.toml. `prek install`
          # writes .git/hooks/pre-commit.
          prek
          # The hooks of .claude/settings.json and .agents/hooks.json run
          # each command as `direnv exec <worktree> <words>`. A machine
          # that has direnv outside the shell does not need this line.
          direnv
          # The commands the hooks call, pinned by flake.lock.
          repo-tools.packages.${system}.default
        ]);
      in
      {
        devShells = {
          default = pkgs.mkShell {
            buildInputs =
              devPackages
              ++ pkgs.lib.optional (builtins.elem system antigravityPlatforms) antigravity;
            shellHook = ''
              export PATH="${devAliases}/bin:$PATH"
            '';
          };
          ci = pkgs.mkShell {
            buildInputs = devPackages;
            SHELLOPTS = "errexit:pipefail";
          };
        };
      }
    );
}
