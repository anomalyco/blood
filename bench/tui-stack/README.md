# tui-stack

Pure-Blood benchmark runner (no `sh`, `awk`, `jq`, `perl`, or Python) for tracking compile time,
incremental check latency, binary size, peak RSS, and runtime throughput of the Blood TUI stack
(`apps/bfzf`) across Blood compiler releases. It lives in `apps/bdev/bench/tui_stack/` as
`blood-dev bench-tui-stack` (using `std.sys.*` with no `std.os.Libc` or FFI), and invokes
`apps/bbench` (via `--bbench`, `PATH`, or built from the checkout) plus OS tools `git`, `cp`, and
optional `/usr/bin/time`, `strip`, and `codesign`.

## Usage

Run via `blood-dev bench-tui-stack` from the repository root (the runner discovers the repository
root from the current directory, or pass `--repo DIR`):

```sh
# Run unit tests (including CLI, raw-byte OsPath, redaction, and schema checks)
blood test apps/bdev/bench/tui_stack/tui_stack_tests.blood

# Build blood-dev once, then preview planned configuration without building
blood build --dev bdev.main -o /tmp/blood-dev
/tmp/blood-dev bench-tui-stack --dry-run

# Append one `blood.app-bench/1` JSONL row per app to bench/tui-stack/releases.jsonl
/tmp/blood-dev bench-tui-stack --blood /path/to/blood --opt 2 --lto thin --runs 5 --warmup 1

# Single app to stdout with Linux core pinning and an optional prebuilt bbench
/tmp/blood-dev bench-tui-stack --blood /path/to/blood --bbench /path/to/bbench --apps bfzf --pin-core 0 --out -
```

## Notes

- **Zero mutation of the live checkout and signal cleanup:** builds run against a fresh temporary
  `--db`, and `check_warm_1line_ms` appends a comment inside an isolated clone/hardlink copy of the
  tree (verifying the target is a regular file whose physical parent directory stays inside the
  scratch copy, rejecting symlinked trees, unlinking before writing, and restoring the file on exit
  or failure). A `std.sys.Signals` watcher holds `SIGINT`, `SIGTERM`, and `SIGHUP` while the
  scratch directory exists, checks for cancellation between steps and after child exits, restores
  any touched scratch file, removes the scratch directory (unless `--keep-work`), and exits with
  `128 + signal` (`130`, `143`, `129`); failing to open or poll the watcher exits 2 with a
  path-free error kind. `bench/tui-stack/releases.jsonl` is listed in
  `bench/tui-stack/.gitignore` so repeated runs do not flip `repo_dirty` to `true`; commit a
  snapshot explicitly with `git add -f` when desired.
- **CLI parsing and raw-byte paths:** arguments are parsed with `std.cli` from
  `std.os.args_bytes()`, and usage errors are mapped to path-free exit-2 diagnostics. `--out`
  preserves raw `std.path.OsPath` bytes on POSIX through `stat_follow_os` and `open_os` append, so
  non-UTF-8 filenames (and files inside an existing non-UTF-8 parent directory) never alias a
  `U+FFFD` sibling. Missing UTF-8 parent directories are created via `std.sys.Fs.make_dir_all`;
  missing non-UTF-8 parent directories fail closed with exit 2 because `std.sys.Fs` does not yet
  provide `make_dir_all_os`. `--repo`, `--blood` (and `BLOOD`), and
  `--bbench` feed `str`-only `std.sys` APIs and reject invalid UTF-8 with exit 2 before any side
  effects. `--runs` is bounded to `1..10000`, `--warmup` to `0..10000`, and `--threads` to `1..8`.
- **No hostnames, usernames, or paths emitted:** JSONL output, `--dry-run` JSON, and stderr
  diagnostics omit or redact hostnames, usernames, and filesystem paths. `host_profile` records
  only `os`, `arch`, `cpu`,
  `cores` (online host CPUs via `blood-dev`'s `ab_cpu_count`, falling back to `1` if unavailable;
  unlike process-affinity counts, `taskset`/cpuset limits are not subtracted), and `mem_bytes`,
  alongside optional `host_load_1m`
  (via `ab_read_loadavg`, non-negative 1-minute load), Linux `steal_jiffies`, and
  `peak_rss_floor_bytes` (`/usr/bin/time`
  baseline on `true`). Custom `--out` paths are displayed as their basename in `--dry-run`,
  `--keep-work` prints only the scratch directory basename under `TMPDIR`, and failed command log
  tails redact workspace, scratch, compiler, `bbench`, home, physical and logical `PWD`, and temp
  directories in one pass, then apply `blood-dev`'s shared redaction to remaining text for
  `/home/<user>`, `/Users/<user>`, usernames (`USER`, `LOGNAME`, `SUDO_USER`, `id -un`), and
  case-insensitive hostnames (literal match for full names of 3+ bytes and short names of 4+ bytes,
  word-bounded for 1-2 byte full and 2-3 byte short names, exempting `localhost` and `localhost.*`,
  with `uname -n` fallback).
  `blood --version` is read from stdout only
  and parsed strictly (`blood_version`,
  `blood_image`, `store_vintage`); `--blood-rev` and `--blood-image` are validated against
  `[A-Za-z0-9._:+=-]`, and `blood_rev` defaults to `null` unless supplied.
- **Compile and incremental timing:** `check_cold_ms`, `build_cold_ms`, `check_warm_noop_ms`, and
  `check_warm_1line_ms` are timed directly in Blood with `std.perf.now_ns()` around
  `std.sys.Process`.
- **`bfzf` timing, regular-file stdin, and corpus:** cycles
  `git ls-tree -r --name-only <corpus-rev>` (default `2d107f1371`, the `v0.0.19` release commit,
  falling back to `HEAD` with a stderr note only when the default is absent such as in a shallow
  clone; invalid explicit revisions fail with exit 2) to 100,000 lines in
  `corpus-100k.txt`, hashes it with `std.crypto.sha256`, and runs the four canonical queries
  (`instclose`, `cli_verdict`, `test`, `compiler blood !test`). One untimed run checks the exit
  status (`0` or `1`) and counts matching lines. Warmups, timed runs, optional Linux core pinning
  (`--pin-core 0..1023`, passed to `bbench --pin` outside the timed sample), and runtime peak RSS
  (from the `test` query's `peak_rss_median_bytes`) are driven by `apps/bbench` with
  `--shell none --stdin corpus-100k.txt` so `bfzf` receives a regular-file fd 0 and takes its
  presized-buffer path. When `bbench` is neither passed with `--bbench` nor found on `PATH`, the
  runner builds `bbench.main` (`--dev`) into the scratch directory using its own temporary `--db`.
  `--ignore-failure` is passed only when the untimed run exits `1`; when `--warmup > 0` in that
  case, warmups run as a separate recorded `bbench --warmup 0 --runs <warmup>` pass so warmup
  crashes are never hidden. Each report is parsed as a complete single-result `bbench.v1` document
  (non-disqualified, matching `stats.runs` and sample count, finite scaled `median_s`), and every
  warmup and timed sample's `exit_code` must match the untimed run's exit code (`0` or `1`).
- **Schema (`blood.app-bench/1`):** every row carries `schema_version: 1`, `v`, compiler
  provenance, `profile`, `opt`, `lto`, `target`, `check_warm_1line_ms`, `wasm_bytes: null`, and
  strictly unit-suffixed keys inside `metrics` (`*_ms`, `*_ns`, `*_bytes`, `*_mib_s`, `*_count`).
  `--profile dev` defaults to `--lto off` and rejects explicit `thin`/`full`.
