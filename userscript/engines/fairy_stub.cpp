// Pieces the WebAssembly build of Fairy-Stockfish needs instead of main.cpp and the Syzygy files:
//  - the tablebase API answers "nothing found" (no files exist in a browser),
//  - fsf_init() / fsf_run() replace main(): fsf_init() starts the engine, fsf_run() reads every UCI line that is waiting on stdin,
//    answers it and returns (a "go" is answered completely before it returns).
#include <iostream>
#include "bitboard.h"
#include "endgame.h"
#include "position.h"
#include "psqt.h"
#include "search.h"
#include "syzygy/tbprobe.h"
#include "thread.h"
#include "tt.h"
#include "uci.h"
#include "piece.h"
#include "variant.h"
#include "xboard.h"
#include "misc.h"

namespace Stockfish::Tablebases {
int      MaxCardinality = 0;
void     init(const std::string&) { MaxCardinality = 0; }
WDLScore probe_wdl(Position&, ProbeState* result) { *result = FAIL; return WDLDraw; }
int      probe_dtz(Position&, ProbeState* result) { *result = FAIL; return 0; }
bool     root_probe(Position&, Search::RootMoves&) { return false; }
bool     root_probe_wdl(Position&, Search::RootMoves&) { return false; }
}  // namespace Stockfish::Tablebases

using namespace Stockfish;
static char  arg0[] = "fairy-stockfish";
static char* argv_[] = {arg0, nullptr};

extern "C" {
void fsf_init() {
    pieceMap.init();
    variants.init();
    CommandLine::init(1, argv_);
    UCI::init(Options);
    Tune::init();
    PSQT::init(variants.find(Options["UCI_Variant"])->second);
    Bitboards::init();
    Position::init();
    Bitbases::init();
    Endgames::init();
    Threads.set(size_t(Options["Threads"]));
    Search::clear();
    Eval::NNUE::init();
}
void fsf_run() { UCI::loop(1, argv_); }
}
