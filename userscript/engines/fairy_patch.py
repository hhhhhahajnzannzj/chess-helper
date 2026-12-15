#!/usr/bin/env python3
"""Copies Fairy-Stockfish's src folder and changes it so that it runs on ONE thread (no std::thread, no mutexes) inside WebAssembly.
Usage: fairy_patch.py <Fairy-Stockfish/src> <output folder>"""
import re, shutil, sys

src, out = sys.argv[1], sys.argv[2]
shutil.copytree(src, out)


def body_end(s, i):
    """index after the closing brace of the block whose first '{' is at or after i"""
    d, j = 0, s.index('{', i)
    while True:
        c = s[j]
        if c == '{': d += 1
        elif c == '}':
            d -= 1
            if d == 0: return j + 1
        j += 1


def replace_func(s, head, new):
    i = s.index(head)
    return s[:i] + new + s[body_end(s, i):]


p = out + '/thread.cpp'
s = open(p).read()
s = replace_func(s, 'Thread::Thread(size_t n)', 'Thread::Thread(size_t n) :\n    idx(n) {\n    searching = false;\n}')
s = replace_func(s, 'Thread::~Thread()', 'Thread::~Thread() { exit = true; }')
s = replace_func(s, 'void Thread::start_searching()', 'void Thread::start_searching() {\n    searching = true;\n    search();  // one thread: the search runs right here and returns when it is over\n    searching = false;\n}')
s = replace_func(s, 'void Thread::wait_for_search_finished()', 'void Thread::wait_for_search_finished() {}')
s = replace_func(s, 'void Thread::idle_loop()', 'void Thread::idle_loop() {}')
open(p, 'w').write(s)

p = out + '/tt.cpp'
s = open(p).read()
s = replace_func(s, 'void TranspositionTable::clear()', 'void TranspositionTable::clear() {\n    std::memset(table, 0, clusterCount * sizeof(Cluster));\n}')
open(p, 'w').write(s)

p = out + '/ucioption.cpp'
s = open(p).read()
s2 = s.replace('o["Threads"] << Option(1, 1, 512, on_threads);', 'o["Threads"] << Option(1, 1, 1, on_threads);')
assert s2 != s
open(p, 'w').write(s2)
print('patched')
