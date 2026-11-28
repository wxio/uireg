#!/usr/bin/env sh
# Compile each sample to the combined AST the preview imports.
#
# `pnpm samples` runs it. It needs `adlc`, which the dev shell holds
# on the platforms that have an upstream build. The output is
# committed, so a checkout without `adlc` still builds; run this
# after an edit to a file under adl/, and commit the JSON beside it.
#
# The sources under adl/ restate types held elsewhere, each file's
# header says where: the playground's samples, the seed of src/vfs.ts,
# and the scaffold's ADL template. The preview can only draw a type
# whose AST is here — the page has no ADL compiler, and the registry
# never compiles ADL.
set -eu
cd "$(dirname "$0")"
for name in ui_hello ui_sample ui_cust_comp ui_date demo; do
  adlc ast -I adl --combined-output "$name-ast.json" "adl/$name.adl"
  echo "samples: wrote $name-ast.json"
done
