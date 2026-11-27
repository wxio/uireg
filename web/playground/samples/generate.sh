#!/usr/bin/env sh
# Compile each sample to the combined AST the page imports.
#
# `pnpm samples` runs it. It needs `adlc`, which the dev shell holds
# on the platforms that have an upstream build. The output is
# committed, so a checkout without `adlc` still builds; run this
# after an edit to a file under adl/, and commit the JSON beside it.
set -eu
cd "$(dirname "$0")"
for name in ui_cust_comp ui_date demo; do
  adlc ast -I adl --combined-output "$name-ast.json" "adl/$name.adl"
  echo "samples: wrote $name-ast.json"
done
