    // ====================================================================== Patricia 5.1 host (WebAssembly "reactor" module)
    /**
     * Runs the Patricia WebAssembly module (built by userscript/engines/build-patricia-wasm.sh). Self-contained on purpose: its text is
     * also put into a Web Worker, so it must not use anything from the outside.
     * @param bytes ArrayBuffer of patricia-5.1.wasm
     * @param emit  called with every line the engine prints
     * @returns Promise of {send(lines)}: gives the engine UCI lines and returns after it has answered them (a "go" is answered
     *          completely before send() returns, the search runs inside it)
     */
    function makePatricia(bytes, emit) {
        let mem = null;
        const stdin = [];
        let cur = null, curPos = 0;
        let outBuf = '';
        const te = new TextEncoder(), td = new TextDecoder();
        const view = () => new DataView(mem.buffer);
        const wasi = {
            environ_sizes_get(a, b) { const v = view(); v.setUint32(a, 0, true); v.setUint32(b, 0, true); return 0; },
            environ_get() { return 0; },
            clock_time_get(id, prec, out) { const t = BigInt(Math.round((typeof performance !== 'undefined' ? performance.timeOrigin + performance.now() : Date.now()) * 1e6)); view().setBigUint64(out, t, true); return 0; },
            fd_close() { return 0; },
            fd_fdstat_get(fd, out) { const v = view(); v.setUint8(out, fd <= 2 ? 2 : 4); v.setUint16(out + 2, 0, true); v.setBigUint64(out + 8, 0n, true); v.setBigUint64(out + 16, 0n, true); return 0; },
            fd_seek() { return 70; },
            fd_read(fd, iovs, n, nread) {
                const v = view(); let total = 0;
                if (fd !== 0) { v.setUint32(nread, 0, true); return 0; }
                for (let i = 0; i < n; i++) {
                    const ptr = v.getUint32(iovs + i * 8, true), len = v.getUint32(iovs + i * 8 + 4, true);
                    let got = 0;
                    while (got < len) {
                        if (!cur || curPos >= cur.length) { cur = stdin.length ? stdin.shift() : null; curPos = 0; if (!cur) break; }
                        const k = Math.min(len - got, cur.length - curPos);
                        new Uint8Array(mem.buffer, ptr + got, k).set(cur.subarray(curPos, curPos + k));
                        got += k; curPos += k;
                    }
                    total += got;
                    if (got < len) break;
                }
                v.setUint32(nread, total, true);
                return 0;                                   // 0 bytes = end of input: the UCI loop returns
            },
            fd_write(fd, iovs, n, nwritten) {
                const v = view(); let total = 0;
                for (let i = 0; i < n; i++) {
                    const ptr = v.getUint32(iovs + i * 8, true), len = v.getUint32(iovs + i * 8 + 4, true);
                    if (fd === 1 || fd === 2) outBuf += td.decode(new Uint8Array(mem.buffer, ptr, len));
                    total += len;
                }
                v.setUint32(nwritten, total, true);
                let p;
                while ((p = outBuf.indexOf('\n')) >= 0) { const line = outBuf.slice(0, p).replace(/\r$/, ''); outBuf = outBuf.slice(p + 1); if (line) emit(line); }
                return 0;
            },
            proc_exit(code) { throw new Error('the engine stopped (' + code + ')'); },
            random_get(ptr, len) { const a = new Uint8Array(mem.buffer, ptr, len); for (let i = 0; i < len; i++) a[i] = (Math.random() * 256) | 0; return 0; }
        };
        return WebAssembly.instantiate(bytes, {wasi_snapshot_preview1: wasi}).then((r) => {
            const ex = r.instance.exports;
            mem = ex.memory;
            if (ex._initialize) ex._initialize();
            ex.patricia_init();
            return {
                send(lines) {
                    for (const l of lines) stdin.push(te.encode(l + '\n'));
                    ex.patricia_run();
                    if (outBuf) { emit(outBuf); outBuf = ''; }
                }
            };
        });
    }


