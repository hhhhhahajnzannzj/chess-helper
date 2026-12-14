#!/usr/bin/env bash
# Builds Patricia 5.1 (MIT, (c) Adam Kulju) as a ONE-THREAD WebAssembly module for the Chess Helper website script.
# Needs: clang-18, lld-18, libc++-18-dev-wasm32, libclang-rt-18-dev-wasm32, wasi-libc, binaryen (wasm-opt), python3, git.
# Usage:  PATRICIA_DIR=/path/to/Patricia WORK=/path/to/new-empty-folder ./build-patricia-wasm.sh
# Output: $WORK/patricia-5.1.wasm
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${WORK:-$(mktemp -d)}"
mkdir -p "$WORK"
if [ -n "$(ls -A "$WORK" 2>/dev/null)" ] && [ -z "${ALLOW_DIRTY:-}" ]; then echo "WORK ($WORK) is not empty; use a new folder"; exit 1; fi
PAT="${PATRICIA_DIR:-$WORK/Patricia}"
if [ ! -d "$PAT/engine/src" ]; then git clone --depth 1 --branch 5.1 https://github.com/Adam-Kulju/Patricia.git "$PAT"; fi

python3 "$HERE/patricia_patch.py" "$PAT/engine/src" "$WORK/src"

# the three networks as plain C arrays
python3 - "$PAT/engine/nets" "$WORK/nets.c" <<'PY'
import sys
d, out = sys.argv[1], sys.argv[2]
with open(out, "w") as o:
    for sym, f in (("g_nnueData", "fingolfin"), ("g_nnue2Data", "finarfin"), ("g_nnue3Data", "feanor")):
        b = open(d + "/" + f + ".nnue", "rb").read()
        o.write("const unsigned char %s[%d] __attribute__((aligned(64))) = {\n" % (sym, len(b)))
        for i in range(0, len(b), 32):
            o.write(",".join(str(x) for x in b[i:i + 32]) + ",\n")
        o.write("};\n")
PY

FLAGS="--target=wasm32-wasi -O3 -DNDEBUG -ffast-math -fno-exceptions -fno-rtti"
cd "$WORK"
clang-18 --target=wasm32-wasi -O2 -c nets.c -o nets.o
clang-18 --target=wasm32-wasi -O2 -c "$HERE/noexc.c" -o noexc.o
clang-18 --target=wasm32-wasi -O2 -I"$WORK/src" -c "$HERE/tbstub.c" -o tbstub.o 2>/dev/null || \
  clang-18 --target=wasm32-wasi -O2 -I"$WORK/src" -I"$WORK/src/fathom/src" -c "$HERE/tbstub.c" -o tbstub.o
clang++-18 $FLAGS -std=c++20 ${SIMD:-} -c "$WORK/src/patricia.cpp" -o patricia.o
clang++-18 --target=wasm32-wasi -mexec-model=reactor -O3 patricia.o nets.o noexc.o tbstub.o -o patricia-raw.wasm \
  -Wl,-z,stack-size=8388608 -Wl,--initial-memory=33554432 -Wl,--max-memory=2147483648 -Wl,--export-dynamic -Wl,--no-entry
wasm-opt -O3 --enable-bulk-memory --enable-sign-ext --enable-mutable-globals --enable-nontrapping-float-to-int ${WOPT:-} patricia-raw.wasm -o patricia-5.1.wasm
ls -l patricia-5.1.wasm
