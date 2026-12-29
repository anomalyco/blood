# tui-stack

Standalone pure-Blood benchmark runner (no `sh`, `awk`, `jq`, `perl`, or Python) for tracking
compile time, incremental check latency, binary size, peak RSS, and runtime throughput of the
Blood TUI stack (`apps/bfzf`) across Blood compiler releases. It lives outside `workspace.blood`
and depends only on `std` (plus OS tools `git`, and optional `/usr/bin/time`, `strip`, `cp`,
`taskset`, and `codesign`).

## Usage

Run from `bench/tui-stack/` using a separate store (the runner discovers the repository root from
the current directory, or pass `--repo DIR`):

```sh
# Run unit tests
blood --db /tmp/tui-stack-db test .

# Self-test helpers and `blood.app-bench/1` schema validator
blood --db /tmp/tui-stack-db run --dev -- --selftest

# Preview planned configuration without building
blood --db /tmp/tui-stack-db run --dev -- --dry-run

# Build the standalone runner binary once, then run from the repo root (or anywhere with --repo)
blood --db /tmp/tui-stack-db build --dev bench.tui_stack.main -o /tmp/tui-stack-bench

# Append one `blood.app-bench/1` JSONL row per app to bench/tui-stack/releases.jsonl
/tmp/tui-stack-bench --blood /path/to/blood --opt 2 --lto thin --runs 5 --warmup 1

# Single app to stdout with Linux core pinning
/tmp/tui-stack-bench --blood /path/to/blood --apps bfzf --pin-core 0 --out -
```

## Notes

- **Zero mutation of the live checkout:** builds run against a fresh temporary `--db`, and
  `check_warm_1line_ms` appends a comment inside an isolated clone/hardlink copy of the tree
  (verifying the target is a regular file whose physical parent directory stays inside the scratch
  copy, rejecting symlinked trees, unlinking before writing, and restoring the file on exit or
  failure). `bench/tui-stack/releases.jsonl` is listed in `bench/tui-stack/.gitignore` so repeated
  runs do not flip `repo_dirty` to `true`; commit a snapshot explicitly with `git add -f` when
  desired.
- **No hostnames or paths emitted:** JSONL output, `--dry-run` JSON, and stderr diagnostics
  omit or redact hostnames, usernames, and filesystem paths. `host_profile` records only `os`,
  `arch`, `cpu`, `cores`, and `mem_bytes`, alongside optional `host_load_1m`, Linux
  `steal_jiffies`, and `peak_rss_floor_bytes` (`/usr/bin/time` baseline on `true`). Custom
  `--out` paths are displayed as their basename in `--dry-run`, `--keep-work` prints only the
  scratch directory basename under `TMPDIR`, and failed command log tails redact workspace,
  scratch, compiler, home, temp, and host strings. `blood --version` is read from stdout only and
  parsed strictly (`blood_version`, `blood_image` from the compiler image hash, `store_vintage`
  from the store format digest); `--blood-rev` and `--blood-image` are validated against
  `[A-Za-z0-9._:+=-]`, and `blood_rev` defaults to `null` unless supplied.
- **In-process monotonic timing:** compile and incremental checks (`check_cold_ms`,
  `build_cold_ms`, `check_warm_noop_ms`, `check_warm_1line_ms`) and `bfzf` queries are timed
  directly in Blood with `std.perf.now_ns()` around `std.sys.Process` so no interpreter startup is
  included in any timed measurement.
- **Schema (`blood.app-bench/1`):** every row carries `schema_version: 1`, `v`, compiler
  provenance, `profile`, `opt`, `lto`, `target`, `check_warm_1line_ms`, `wasm_bytes: null`, and
  strictly unit-suffixed keys inside `metrics` (`*_ms`, `*_ns`, `*_bytes`, `*_mib_s`, `*_count`).
  `--profile dev` defaults to `--lto off` and rejects explicit `thin`/`full`; `--threads` is `1..8`.
- **`bfzf` timing & corpus:** cycles `git ls-tree -r --name-only <corpus-rev>` (default
  `d58525c128`, falling back to `HEAD` only when the default is absent; invalid explicit revisions
  fail with exit 2) to 100,000 lines, hashes it with `std.crypto.sha256`, and measures the four
  canonical queries (`instclose`, `cli_verdict`, `test`, `compiler blood !test`) with
  `bfzf -j <threads> -f`. The in-memory corpus is streamed over `std.sys.StdinMode.Pipe` (since
  `std.sys.StdinMode` does not yet offer direct file redirection), and exit status `1` (no
  matches) is distinguished from `taskset` failures (probed up front and checked on stderr) or
  `bfzf` exit `2`.
