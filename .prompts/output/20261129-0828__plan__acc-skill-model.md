**`acc` uses your `agy` default model.** It does not pin `--model` yet.

- [flake.nix](file:///home/garym/devel/sheafdb-workspace/uireg/flake.nix#L230-L232) runs `agy -p "/acc" --mode auto --effort low` and forwards extra arguments.
- [docs/antigravity.md](file:///home/garym/devel/sheafdb-workspace/uireg/docs/antigravity.md#L101-L106) notes that model IDs depend on your account, so pinning an unverified ID could break `acc`.
- Override for one run with `acc --model <id>`. To pin a fast model (like `cc` pins `haiku`), send me the ID from `agy models` and I will update [flake.nix](file:///home/garym/devel/sheafdb-workspace/uireg/flake.nix#L232).

20261129 - 08:28 **Next**: Run `agy models` and tell me which model ID you want `acc` to pin.
