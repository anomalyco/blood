# `tools/own-shadow`

Standalone, pure-Blood differential checker that compares `blood --json check` between a baseline
and a candidate compiler binary. It keeps its own `workspace.blood` outside the root workspace so
normal loads and builds pay zero cost, with no dependencies, no FFI, and no compiler edits.

## What it compares

For each scope (default: `std/`, `compiler/`, `pkg/`, `apps/`), `own-shadow` runs both binaries
against separate `--db` stores (reused across scopes within one run, removed on exit unless
`--keep-dbs` or caller-supplied stores are used) and compares `QueryReport`:

- **Verdict & diagnostics:** `ok`, `stage`, diagnostic multiset and order, and `causes`
  (`b2.query.diagnostics.v1` on check reports; `b2.query.load-faults.v1` on load refusals). Any
  dropped or replaced baseline diagnostic, or `ok: false -> true`, is classified as
  `NEW_ACCEPTANCE` (stop-ship).
- **Facet-digest answers:** `answers` (`b2.query.answers.v1` on check reports;
  `b2.query.refusals.v1` on load refusals), which hashes every member's `Phase.Access`
  `.ControlFlowLoan` (packed `BodyFactsSig`) and `.CheckedUnit` (packed `AccessUnit`) digests
  (plus `Contract` and `Check` on bare workspace checks), alongside `head`, `roots`, `bindings`,
  and `defs`. Because `answers` combines both `Access` facets into one digest, any 1-bit change is
  detected, though distinguishing a `FactsSig` diff from a `CheckedUnit` diff requires inspecting
  the narrowed file directly.
- **Read counts:** `work.observations` and `work.absent` drift is reported as `read_diff=true` on
  each top-level scope and on diverging narrowed entries, and treated as `ANSWER_DIFF` (including
  during narrowing) when `--strict-reads` is passed.
- **Warm narrowing:** when a directory scope reports `ANSWER_DIFF` with matching `head`,
  `own-shadow` probes child `.blood` files and subdirectories with `--frozen` against the warm
  stores (skipping hidden entries, symlinks, `target/`, `package.blood`, `workspace.blood`, and
  directories without `.blood` files), stopping at `--max-diffs` (default `20`).

## Usage

Build and run unit tests (with a compiler that has a `std-store`):

```sh
(cd tools/own-shadow && blood test && blood build own_shadow.main -o /tmp/own-shadow)
```

Compare two binaries on a checkout:

```sh
BLOOD_STD_STORE=0 BLOOD_JOBS=4 /tmp/own-shadow \
  --root . --base /path/to/base/blood --cand /path/to/cand/blood std/ compiler/
```

Compare two pre-warmed stores (for example `BLOOD_JOBS=1` vs `BLOOD_JOBS=4` determinism):

```sh
BLOOD_STD_STORE=0 /tmp/own-shadow \
  --root . --base /path/to/blood --cand /path/to/blood \
  --base-db /tmp/db-j1 --cand-db /tmp/db-j4 --frozen --json compiler/
```

`BLOOD_STD_STORE=0` is required in the caller's environment; other environment variables are
inherited unchanged so `std.sys.Process` preserves raw OS environment bytes and its profiling
filter. Run from a clean environment. Binaries with different store vintages produce different
`head` and `roots` digests, so compare matched-base builds for `answers` parity.

## Exit codes

- `0`: all scopes matched
- `1`: `NEW_REFUSAL`, `ORDER_DIFF`, or `ANSWER_DIFF`
- `2`: usage, environment, spawn, timeout, or invalid-JSON error
- `3`: `NEW_ACCEPTANCE` (stop-ship; takes precedence over `1` and `2`)
