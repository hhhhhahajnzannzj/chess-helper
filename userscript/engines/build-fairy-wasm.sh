#!/usr/bin/env bash
# Builds Fairy-Stockfish (GPL-3.0, the Fairy-Stockfish developers) as a ONE-THREAD WebAssembly module for the Chess Helper website
# script: it plays chess and the Lichess variants (Chess960, Crazyhouse, Atomic, Antichess, King of the Hill, Three-check, Horde,
# Racing Kings). No neural network file: the classical evaluation is used.
# Needs: clang-18, lld-18, libc++-18-dev-wasm32, libclang-rt-18-dev-wasm32, wasi-libc, binaryen (wasm-opt), python3, git.
# Usage:  FAIRY_DIR=/path/to/Fairy-Stockfish WORK=/path/to/new-empty-folder ./build-fairy-wasm.sh
# Output: $WORK/fairy-stockfish.wasm
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${WORK:-$(mktemp -d)}"
mkdir -p "$WORK"
if [ -n "$(ls -A "$WORK" 2>/dev/null)" ] && [ -z "${ALLOW_DIRTY:-}" ]; then echo "WORK ($WORK) is not empty; use a new folder"; exit 1; fi
FSF="${FAIRY_DIR:-$WORK/Fairy-Stockfish}"
if [ ! -d "$FSF/src" ]; then git clone --depth 1 https://github.com/fairy-stockfish/Fairy-Stockfish.git "$FSF"; fi
python3 "$HERE/fairy_patch.py" "$FSF/src" "$WORK/src"
cd "$WORK"
FLAGS="--target=wasm32-wasi -O3 -DNDEBUG -DNNUE_EMBEDDING_OFF -DNO_PREFETCH -fno-exceptions -fno-rtti -std=c++17 -w -I$HERE/fairy-shim -I$WORK/src"
clang-18 --target=wasm32-wasi -O2 -c "$HERE/noexc.c" -o noexc.o
OBJS="noexc.o"
for f in $(cd src && ls *.cpp nnue/*.cpp nnue/*/*.cpp | grep -v -E '^(main|ffishjs|pyffish)\.cpp$'); do
  o="$(echo "$f" | tr '/' '_').o"
  clang++-18 $FLAGS -c "src/$f" -o "$o" &
  OBJS="$OBJS $o"
  while [ "$(jobs -r | wc -l)" -ge 4 ]; do sleep 0.2; done
done
wait
clang++-18 $FLAGS -c "$HERE/fairy_stub.cpp" -o fairy_stub.o
OBJS="$OBJS fairy_stub.o"
clang++-18 --target=wasm32-wasi -mexec-model=reactor -O3 $OBJS -o fairy-raw.wasm \
  -Wl,-z,stack-size=8388608 -Wl,--initial-memory=67108864 -Wl,--max-memory=2147483648 -Wl,--export-dynamic -Wl,--no-entry
wasm-opt -O3 --enable-bulk-memory --enable-sign-ext --enable-mutable-globals --enable-nontrapping-float-to-int ${WOPT:-} fairy-raw.wasm -o fairy-stockfish.wasm
ls -l fairy-stockfish.wasm
