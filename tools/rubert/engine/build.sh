#!/bin/sh
set -eu
cd "$(dirname "$0")"
target=../../../apps/extension/src/newmean/semantic/encoder/wasm.ts
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
clang --target=wasm32 -msimd128 -mbulk-memory -O3 -nostdlib -ffp-contract=off \
  -Wl,--no-entry,--stack-first,--strip-all,--export-memory,--export=__stack_pointer \
  -Wl,--export=input,--export=output,--export=weights,--export=size,--export=init,--export=run \
  -Wall -Wextra -Werror encoder.c -o "$tmp"
{
  echo '// Generated from tools/rubert/engine/encoder.c via build.sh.'
  printf "export const wasm = '"
  base64 -w0 "$tmp"
  echo "';"
} > "$target"
