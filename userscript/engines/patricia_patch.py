#!/usr/bin/env python3
"""
Patches a copy of the Patricia 5.1 chess engine source (MIT license, (c) Adam Kulju) so that it builds as ONE-THREAD WebAssembly
that can run inside a browser page:

  * no threads (browsers give a page no shared memory): the search runs inside the "go" command and returns when it is done,
  * the three networks are linked in as plain arrays (the original uses an assembler .incbin trick that wasm does not have),
  * tablebases are stubbed out,
  * the UCI loop can be re-entered: patricia_run() handles every line that is waiting and returns.

Usage: patricia_patch.py <Patricia/engine/src folder> <output folder>
"""
import os, re, shutil, sys

src, out = sys.argv[1], sys.argv[2]
if os.path.exists(out):
    shutil.rmtree(out)
shutil.copytree(src, out)


def edit(name, fn):
    p = os.path.join(out, name)
    s = open(p, encoding="utf-8").read()
    t = fn(s)
    assert t != s, "nothing changed in " + name
    open(p, "w", encoding="utf-8").write(t)


def rep(s, a, b, count=1):
    assert a in s, "text not found: " + a[:70]
    return s.replace(a, b, count)


# ---- utils.h: no thread / mutex / condition_variable, a barrier that does nothing
def utils(s):
    for inc in ("#include <condition_variable>\n", "#include <mutex>\n", "#include <thread>\n"):
        s = rep(s, inc, "")
    s = rep(s, "struct ThreadData {",
            "struct FakeThread {\n  FakeThread() = default;\n  template <class F, class... A> FakeThread(F &&, A &&...) {}\n"
            "  bool joinable() const { return false; }\n  void join() {}\n};\n\nstruct ThreadData {")
    s = rep(s, "std::vector<std::thread> threads;", "std::vector<FakeThread> threads;")
    a = s.index("class Barrier {")
    b = s.index("Barrier reset_barrier{1};")
    s = s[:a] + ("class Barrier {\npublic:\n  Barrier(int64_t) {}\n  auto reset(int64_t) -> void {}\n  auto arrive_and_wait() {}\n};\n\n") + s[b:]
    # a small default hash (the host sets the real size with "setoption name Hash")
    s = rep(s, "uint64_t TT_size = (1 << 20);", "uint64_t TT_size = (1 << 16);")
    return s


edit("utils.h", utils)


# ---- search.h: the "human" delay used a sleep; there is no thread to sleep
def search(s):
    s = re.sub(r"std::this_thread::sleep_for\(std::chrono::milliseconds\(\s*thread_info\.opt_time - time_elapsed\(thread_info\.start_time\)\)\);",
               "/* no sleeping in the browser */", s)
    assert "sleep_for" not in s
    return s


edit("search.h", search)


# ---- nnue.h: networks as plain arrays
def nnue(s):
    s = rep(s, '#define INCBIN_PREFIX g_\n#include "incbin.h"\n#undef INCBIN_ALIGNMENT\n#define INCBIN_ALIGNMENT 64\n', "")
    s = rep(s, 'INCBIN(nnue, "nets/fingolfin.nnue");\nINCBIN(nnue2, "nets/finarfin.nnue");\nINCBIN(nnue3, "nets/feanor.nnue");',
            'extern "C" const unsigned char g_nnueData[];\nextern "C" const unsigned char g_nnue2Data[];\nextern "C" const unsigned char g_nnue3Data[];')
    return s


edit("nnue.h", nnue)


# ---- uci.h: the search runs inside "go"; no thread objects
def uci(s):
    s = rep(s, "void run_thread(Position &position, ThreadInfo &thread_info, std::thread &s) {",
            "void run_thread(Position &position, ThreadInfo &thread_info, FakeThread &s) {")
    s = rep(s, "    s = std::thread(search_human, std::ref(position), std::ref(thread_info));",
            "    search_human(position, thread_info);")
    s = rep(s, "    s = std::thread(search_position, std::ref(position), std::ref(thread_info),\n                    std::ref(TT));",
            "    search_position(position, thread_info, TT);")
    s = rep(s, "  std::thread s;\n", "  FakeThread s;\n")
    # one thread only; the banner and the starting position only once
    s = rep(s, '  printf("Patricia Chess Engine, written by Adam Kulju\\n\\n\\n");\n\n  new_game(thread_info, TT);\n  set_board(position, thread_info,\n            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");\n',
            '  static bool first_call = true;\n  if (first_call) {\n    first_call = false;\n    printf("Patricia Chess Engine, written by Adam Kulju (WebAssembly, one thread)\\n");\n'
            '    new_game(thread_info, TT);\n    set_board(position, thread_info,\n              "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");\n  }\n')
    s = rep(s, "        thread_data.num_threads = value;", "        value = 1;  // browsers give a page no threads\n        thread_data.num_threads = value;")
    return s


edit("uci.h", uci)


# ---- patricia.cpp: exported entry points instead of main
open(os.path.join(out, "patricia.cpp"), "w", encoding="utf-8").write('''#include "search.h"
#include "uci.h"
#include <memory>
#include <stdio.h>

// WebAssembly "reactor" build: the page calls patricia_init() once, then patricia_run() every time it has put new UCI lines on
// standard input. patricia_run() handles every waiting line (a "go" is answered before it returns) and comes back at the end of input.
static Position g_position;
static std::unique_ptr<ThreadInfo> g_thread_info;

extern "C" __attribute__((export_name("patricia_init"))) void patricia_init() {
  g_thread_info = std::make_unique<ThreadInfo>();
  init_LMR();
  init_bbs();
}

extern "C" __attribute__((export_name("patricia_run"))) void patricia_run() {
  std::cin.clear();
  clearerr(stdin);
  uci(*g_thread_info, g_position);
}
''')
print("patched Patricia source written to", out)
