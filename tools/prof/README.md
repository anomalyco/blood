# prof

Lightweight Linux `LD_PRELOAD` profiling helpers used by `blood profile` and `blood-dev bench-run --collect-counters`.

- `cnt_auto.c` (`libcnt.so`): counts `malloc`, `calloc`, `realloc`, `free`, allocated bytes, and `memcpy` / `memmove` / `memset` calls and bytes.
- `prof_auto.c` (`libprof.so`): samples instruction pointers via `SIGPROF` (`ITIMER_PROF`) and resolves text symbols (`[tTwW]`) with `nm -n` (falling back to `dladdr`).
- `blood-dev build-prof`: compiles both shared objects with `-std=c11 -O2 -Wall -Wextra -Werror -shared -fPIC` (plus `-fno-builtin` for `cnt_auto.c`).

Linux only. `prof_auto.c` supports `x86_64` and `aarch64`.

## Build

```sh
blood-dev build-prof [--repo DIR] [--out-dir DIR]
```

`--repo DIR` selects the repository root (default: discovered from the working directory). `--out-dir DIR` defaults to `<repo-root>/target/prof`; missing directories are created with mode `0700`, and on POSIX the output directory must not be a symbolic link, must be owned by the current user, and must not be group- or world-writable (otherwise it exits 2). `CC` defaults to `clang-23`, then `clang`, then `cc`.

## Usage

```sh
LD_PRELOAD=target/prof/libcnt.so <cmd...>
LD_PRELOAD=target/prof/libprof.so <cmd...>
```

## Environment variables

| Variable | Helper | Default | Description |
| --- | --- | --- | --- |
| `CNT_OUT` | `libcnt.so` | `stderr` | Output file path. |
| `CNT_FORMAT` | `libcnt.so` | text | Set to `json` for single-line JSON output. |
| `PROF_US` | `libprof.so` | `100` | `ITIMER_PROF` interval in microseconds (clamped to `10..1000000`). |
| `PROF_TOP` | `libprof.so` | `20` | Maximum symbols printed (clamped to `1..200`). |
| `PROF_OBJ` | `libprof.so` | main executable | Substring match against `dlpi_name` for primary symbol lookup. |
| `PROF_BIN` | `libprof.so` | resolved `/proc/self/exe` | Explicit binary passed to `nm -n` (or matched `PROF_OBJ` path when `PROF_OBJ` is set). |
| `PROF_OUT` | `libprof.so` | `stderr` | Output file path. |
| `CC` | `blood-dev build-prof` | `clang-23` / `clang` / `cc` | C compiler. |

## Notes

- Build Blood release binaries with `--symbols` when sampling symbols, since release builds strip `.symtab`.
- `libprof.so` stops `ITIMER_PROF`, restores `SIGPROF` to `SIG_DFL`, and unsets `LD_PRELOAD` before spawning `nm` via `pipe()` + `fork()` + `execlp()` without a shell.
- `libprof.so` captures up to 250,000 samples per process; additional hits are counted as `dropped`.
