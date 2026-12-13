/* Tablebases are not available in the browser build: every probe says "not found". */
#include "fathom/src/tbprobe.h"
unsigned TB_LARGEST = 0;
bool tb_init(const char *_path) { (void)_path; TB_LARGEST = 0; return false; }
void tb_free(void) {}
unsigned tb_probe_wdl_impl(uint64_t a, uint64_t b, uint64_t c, uint64_t d, uint64_t e, uint64_t f, uint64_t g, uint64_t h, unsigned ep, bool turn) {
  (void)a; (void)b; (void)c; (void)d; (void)e; (void)f; (void)g; (void)h; (void)ep; (void)turn;
  return TB_RESULT_FAILED;
}
