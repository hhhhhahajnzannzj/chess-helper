/* The system libc++ was built with exceptions; this engine is built without them. Anything that would throw traps instead. */
void *__cxa_allocate_exception(unsigned long n) { (void)n; __builtin_trap(); }
void __cxa_throw(void *a, void *b, void (*c)(void *)) { (void)a; (void)b; (void)c; __builtin_trap(); }
